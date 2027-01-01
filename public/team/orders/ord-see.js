/**
 * @file ord-see.js — คำกับรูปของหน้าเช็กสถานะที่เซล / แอดมินเปิดเอง (check.html) ไม่ยุ่งกับหน้าจอและฐาน · ไม่พึ่งไฟล์อื่น หน้าจะได้เปิดไวบนมือถือ
 *
 * OrdSee.codes(ข้อความ) → เลขที่น่าจะเป็นออเดอร์หรือ Tracking ตัดซ้ำแล้ว (วางทั้งแชทได้ · วิธีจับเลขเดียวกับหน้าออเดอร์)
 * OrdSee.clean(res) → ผลจากฐานที่ตัดเลขวันที่ เวลา เบอร์โทรซึ่งไม่ใช่ออเดอร์ทิ้ง
 * OrdSee.say(o, {now, trucks}) → {t: สถานะ, s: รายละเอียดสั้น ๆ, c: สี ok | wr | '' | gy, i: รูป} · o = ผลของ team_private.see_of (supabase/team.sql team_v42_see) · ไม่ส่ง o = ไม่มีในระบบ
 *   บอกแค่ถึงขั้นแพ็กแล้ว ไม่บอกว่าส่งแล้ว: ระบบเราไม่รู้ว่าขนส่งรับไปหรือยัง ให้กดเลข Tracking ไปดูที่เว็บขนส่ง
 * OrdSee.text(res, {now, trucks}) → ข้อความวางตอบในแชท หน้าตาเดียวกับ OrdTrack.answer · sum(res) → [[คำ, กี่ออเดอร์]] · web(ขนส่ง, Tracking) → ที่อยู่เว็บขนส่ง | '' · icon(i) → svg
 * OrdSee.last(ที่เก็บ, กุญแจ, now) → {list, add(เลข), wipe} เลขที่เช็กล่าสุดของเครื่องนี้ จดแค่เลขกับเวลา หมดอายุเอง 14 วัน
 */
(function (G) {
  'use strict';

  const MAX = 50, KEEP = 20, AGE = 14 * 864e5;
  const day = (t) => new Date(new Date(t).getTime() + 7 * 36e5).toISOString(), dayOf = (t) => day(t).slice(0, 10), hm = (t) => day(t).slice(11, 16), dm = (d) => d.slice(8, 10) + '/' + d.slice(5, 7);
  const junk = (c) => /^\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?$|^\d{4}-\d\d-\d\d$|^0[1-9]\d?-?\d{3}-?\d{4}$|^\d{1,2}[:.]\d{2}$/.test(c);
  const codes = (text) => Array.from(new Set(String(text || '').toUpperCase().split(/[^A-Z0-9\-\/_.#]+/).map((x) => x.replace(/^[-\/_.#]+|[-\/_.#]+$/g, '')).filter((x) => /\d{3}/.test(x) && /^[A-Z0-9][A-Z0-9/_.#-]{3,59}$/.test(x))));
  const clean = (res) => res.filter((r) => r.o.length || !junk(r.c));

  const WHY = { dup: 'เลขซ้ำกับออเดอร์เดิม รอเลือกว่าจะส่งไหม', chg: 'ของเปลี่ยนหลังแพ็กแล้ว กำลังแก้' };
  function say(o, x) {
    if (!o) return { t: 'ไม่มีในระบบ', s: 'เลขอาจผิด หรือไฟล์ยังไม่เข้า', c: 'gy', i: 'none' };
    const today = dayOf(x.now), at = hm(x.now), truck = (x.trucks || {})[o.car] || '', go = o.day > today ? 'ส่ง ' + dm(o.day) : o.appt ? 'นัด ' + o.appt : o.day === today && truck > at ? 'รถออก ' + truck : '', back = o.ask ? ' · ขอกลับมาส่ง รอคลังรับ' : '', pre = o.pre ? ' · ไฟล์ยังไม่เข้า' : '';
    if (o.k === 'done') return { t: 'แพ็กแล้ว', s: [(dayOf(o.at) === today ? '' : dm(dayOf(o.at)) + ' ') + hm(o.at) + ' น.', go].filter(Boolean).join(' · '), c: 'ok', i: 'done' };
    if (o.k === 'wait') return { t: o.ok ? 'แพ็กแล้ว ' + o.ok + '/' + o.n + ' กล่อง' : o.busy ? 'กำลังแพ็ก' : 'รอแพ็ก', s: go, c: '', i: o.ok || o.busy ? 'half' : 'wait' };
    if (o.k === 'stuck') return { t: 'พักไว้', s: WHY[o.why] || (o.why ? o.why + ' คลังกำลังจัดการ' : 'คลังกำลังจัดการ'), c: 'wr', i: 'warn' };
    if (o.k === 'data') return { t: 'ข้อมูลไม่ครบ', s: 'รอโลจิสเติมข้อมูล', c: 'wr', i: 'warn' };
    if (o.k === 'post') return { t: 'เลื่อนส่ง', s: (o.to ? 'ไป ' + dm(o.to) : 'ยังไม่รู้วัน') + back + pre, c: 'gy', i: 'post' };
    if (o.k === 'erp') return { t: 'อยู่ในใบงานคนรถ', s: ['JST', go].filter(Boolean).join(' · '), c: '', i: 'wait' };
    return { t: 'ยกเลิก', s: (back + pre).replace(/^ · /, ''), c: 'gy', i: 'off' };
  }
  const each = (res, f) => res.reduce((a, r) => a.concat(r.o.length ? r.o.map((o) => f(o, r.c)) : [f(null, r.c)]), []);
  const text = (res, x) => ['สถานะ ' + dm(dayOf(x.now)) + ' เวลา ' + hm(x.now) + ' น.'].concat(each(res, (o, c) => {
    const s = say(o, x); if (!o) return c + '  ' + s.t; return [o.so, o.car, (s.t === 'รอแพ็ก' ? 'กำลัง' : '') + s.t + (s.s ? ' ' + s.s.replace(/ · /g, ' ') : ''), o.k === 'done' && o.trk ? 'Tracking ' + o.trk.join(' ') : ''].filter(Boolean).join('  ');
  })).join('\n');
  function sum(res) {
    const N = ['แพ็กแล้ว', 'รอแพ็ก', 'มีปัญหา', 'เลื่อน', 'ยกเลิก', 'ใบงานคนรถ', 'ไม่มีในระบบ'], at = { done: 0, wait: 1, stuck: 2, data: 2, post: 3, off: 4, erp: 5 }, n = N.map(() => 0); each(res, (o) => { n[o ? at[o.k] : 6]++; }); return N.map((t, i) => [t, n[i]]).filter((v) => v[1]);
  }
  /** เว็บเช็กพัสดุทางการของขนส่ง เปิดแล้วเลขอยู่ในช่องให้เลย (ลองด้วยเลขสมมติ 1 ม.ค. 2027) */
  const WEB = { KEX: 'https://th.kex-express.com/th/track/?track=', Best: 'https://www.best-inc.co.th/track?bills=' };
  const web = (car, c) => (WEB[car] ? WEB[car] + encodeURIComponent(c) : '');
  /** ยังขยับได้อีก = ต้องดึงใหม่เรื่อย ๆ */
  const open = (res) => res.some((r) => !r.o.length || r.o.some((o) => o.k !== 'done' && o.k !== 'off'));

  const IC = {
    wait: '<circle class="l" cx="8" cy="8" r="5.6"/>', half: '<circle class="l" cx="8" cy="8" r="5.6"/><path class="f" d="M8 4.4a3.6 3.6 0 0 1 0 7.2z"/>', done: '<circle class="f" cx="8" cy="8" r="7"/><path class="w" d="m4.9 8.2 2.1 2.1 4.1-4.3"/>', warn: '<path class="tri" d="M8 1.8 14.8 14H1.2z"/><path class="tm1" d="M8 6v3.6M8 11v1.5"/>',
    off: '<path class="l" d="m3.5 3.5 9 9m0-9-9 9"/>', post: '<circle class="l" cx="8" cy="8" r="5.8"/><path class="l" d="M8 4.8V8l2.2 1.6"/>', none: '<circle class="l" cx="8" cy="8" r="5.8" stroke-dasharray="2.6 1.8"/>',
  };
  const icon = (i) => '<svg class="si" viewBox="0 0 16 16" aria-hidden="true">' + (IC[i] || '') + '</svg>';

  function last(store, key, now) {
    let L = []; try { L = JSON.parse(store.getItem(key)) || []; } catch (e) { /* อ่านไม่ได้ = เริ่มใหม่ */ }
    L = (Array.isArray(L) ? L : []).filter((x) => x && typeof x.c === 'string' && codes(x.c)[0] === x.c && x.t > now() - AGE).slice(0, KEEP); const save = () => { try { store.setItem(key, JSON.stringify(L)); } catch (e) { /* เครื่องเต็ม: จำจนปิดหน้า */ } };
    return { list: () => L.map((x) => x.c), add: (l) => { const t = now(); L = l.map((c) => ({ c, t })).concat(L.filter((x) => !l.includes(x.c))).slice(0, KEEP); save(); }, wipe: () => { L = []; save(); } };
  }

  /** เลขที่วางมาคือเลขออเดอร์นี้เอง (ไม่ใช่ Tracking) */
  const same = (so, c) => c === so || c.replace(/-B\d{1,2}$/, '') === so;

  G.OrdSee = { MAX, same, codes, clean, junk, say, text, sum, web, open, icon, last, hm };
})(typeof window !== 'undefined' ? window : globalThis);
