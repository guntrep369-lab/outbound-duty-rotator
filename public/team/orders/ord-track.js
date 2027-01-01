/**
 * @file ord-track.js — ออเดอร์ถึงไหนแล้ว: ทางเดินงาน · เส้น 3 ขั้น (ไฟล์ พิมพ์ แพ็ก) · ข้อความตอบคนถาม · หมุด (ไม่ยุ่งกับหน้าจอ)
 *
 * OrdTrack.stage(o) → need ติดอยู่ · lab รอพิมพ์ใบ · wait รอแพ็ก · done แพ็กแล้ว · post เลื่อน · off ยกเลิก · erp JST
 *   1 ออเดอร์อยู่ช่องเดียว ทุกช่องรวมกัน = ทั้งหมด · มีเรื่องรอคนกด = ติดอยู่ เสมอ (แพ็กแล้วหรือยกเลิกแล้วก็ตาม) · KEX วันที่ยังไม่มี PDF พิมพ์จากเว็บของเขา ไม่มีช่องรอพิมพ์ใบ
 * OrdTrack.steps(o) → [{k, v}] 3 ขั้น · k = ok ผ่านแล้ว · bad ติดตรงนี้ · wr ต้องทำอีกรอบ · part ทำไปบางส่วน (v = 0–1) · skip ระบบไม่รู้ · '' ยังไม่ถึง | null = เลื่อน ยกเลิก JST
 * OrdTrack.say(o) → {t: คำสั้น ๆ, w: รอใคร} ใช้คำชุดเดียวกันทั้งตาราง แผ่นรายละเอียด และข้อความตอบ
 * OrdTrack.answer(ออเดอร์, {now, cars: A.cars(), miss}) → ข้อความวางในแชท 1 ออเดอร์ 1 บรรทัด ไม่มีชื่อ เบอร์ ที่อยู่ลูกค้า
 * OrdTrack.pins(now) → หมุดของเครื่องนี้ จดแค่ ขนส่ง|เลขออเดอร์ กับเวลาที่ปัก หมดอายุเอง 14 วัน
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, PIN = 'wms:team:odPin', KEEP = 14 * 864e5, MAX = 60;

  function stage(o) {
    if (o.need.length || ['stop', 'data', 'hold'].includes(o.st)) return 'need';
    if (!o.live) return { post: 'post', cancel: 'off' }[o.st] || 'erp';
    if (o.st === 'done') return 'done'; const l = o.lab.k;
    return l === 'old' || (['no', 'pdf', 'size', 'addr'].includes(l) && !o.part && !o.busy) ? 'lab' : 'wait';
  }
  const is = (k) => (o) => stage(o) === k, TODO = ['need', 'lab', 'wait'];
  /** [ช่อง, ชื่อ, เข้าช่องนี้ไหม] · left ไม่มีปุ่ม ใช้ตอนกดเจ้าที่อาจไม่ทันรถ */
  const VIEWS = [['all', 'ทั้งหมด', () => true], ['need', 'ติดอยู่', is('need')], ['lab', 'รอพิมพ์ใบ', is('lab')], ['wait', 'รอแพ็ก', is('wait')], ['done', 'แพ็กแล้ว', is('done')], ['post', 'เลื่อน', is('post')], ['off', 'ยกเลิก', is('off')], ['erp', 'JST', is('erp')], ['left', 'ยังเหลือ', (o) => !!o.left]];

  /** เรื่องไหนทำให้ติดที่ขั้นไหน */
  const AT = { data: 0, stale: 0, dup: 0, two: 0, ask: 0, size: 1, addr: 1, tel: 1, diff: 1, hold: 2, chg: 2, again: 2, pull: 2 };
  function steps(o) {
    if (!o.live) return null; const bad = o.need.map((n) => AT[n.k]), at = (i) => bad.includes(i), done = o.st === 'done', l = o.lab.k;
    return [{ k: at(0) || o.st === 'data' || o.st === 'stop' ? 'bad' : 'ok' }, { k: at(1) ? 'bad' : l === 'ok' ? 'ok' : l === 'web' || (!l && o.car === 'KEX') || done ? 'skip' : l === 'old' || l === 'pdf' ? 'wr' : '' },
      { k: at(2) || o.st === 'hold' ? 'bad' : done ? 'ok' : o.part || o.busy ? 'part' : '', v: o.n ? o.ok / o.n : 0 }];
  }

  const dm = (d) => (d ? C.dm(d) : '');
  function say(o) {
    const n = o.need[0], k = stage(o), l = o.lab.k; if (n) return { t: n.k === 'hold' && n.t !== 'พักไว้' ? 'พักไว้ ' + n.t : n.t, w: n.w };
    const t = {
      need: { stop: 'หยุดรอเลือก', data: 'ข้อมูลไม่ครบ', hold: 'พักไว้' }[o.st], lab: { old: 'ของเปลี่ยน ต้องพิมพ์ใหม่', pdf: 'รอ PDF จาก ' + o.car }[l] || 'รอพิมพ์ใบ', wait: o.part ? 'แพ็กแล้ว ' + o.ok + '/' + o.n + ' กล่อง' : o.busy ? 'กำลังแพ็ก' : 'รอแพ็ก',
      done: o.pass ? 'หัวหน้าให้ผ่าน' : 'แพ็กแล้ว', post: o.ghost ? 'แจ้งเลื่อนไว้ก่อน ไฟล์ยังไม่เข้า' : o.to ? 'เลื่อนไป ' + dm(o.to) : 'เลื่อน ยังไม่รู้วัน', off: o.ghost ? 'แจ้งยกเลิกไว้ก่อน ไฟล์ยังไม่เข้า' : 'ยกเลิก', erp: 'JST ขึ้นใบงานคนรถ',
    }[k]; return { t, w: '' };
  }

  function answer(list, x) {
    const today = C.dayOf(x.now), car = (k) => (x.cars || []).find((c) => c.car === k) || {}, when = (t) => (C.dayOf(t) === today ? '' : dm(C.dayOf(t)) + ' ') + C.hm(t) + ' น.';
    const one = (o) => {
      const k = stage(o), c = car(o.car), s = say(o).t, l = [o.so, o.car];
      if (k === 'done') l.push('แพ็กแล้ว ' + when(o.at), o.trk.length ? 'Tracking ' + o.trk.join(' ') : '');
      else if (k === 'lab' || k === 'wait') l.push((/^รอ(แพ็ก|พิมพ์)/.test(s) ? 'กำลัง' : '') + s + (o.day > today ? ' ส่ง ' + dm(o.day) : o.appt ? ' นัด ' + o.appt : c.t && c.m >= 0 ? ' รถออก ' + c.t : ''));
      else l.push(s); return l.filter(Boolean).join('  ');
    };
    return ['สถานะ ' + dm(today) + ' เวลา ' + C.hm(x.now) + ' น.'].concat(list.map(one)).concat((x.miss || []).map((c) => c + '  ไม่มีในระบบ')).join('\n');
  }

  function pins(now) {
    let m = {}; try { m = JSON.parse(G.localStorage.getItem(PIN)) || {}; } catch (e) { /* อ่านไม่ได้ = เริ่มใหม่ */ }
    Object.keys(m).forEach((k) => { if (!(m[k] > now() - KEEP)) delete m[k]; });
    const save = () => { try { G.localStorage.setItem(PIN, JSON.stringify(m)); } catch (e) { /* เครื่องเต็ม: หมุดอยู่จนปิดหน้า */ } }, list = () => Object.keys(m).sort((a, b) => m[b] - m[a]);
    return { list, has: (k) => !!m[k], flip: (k) => { if (m[k]) delete m[k]; else { m[k] = now(); list().slice(MAX).forEach((x) => { delete m[x]; }); } save(); return !!m[k]; }, set: (l) => { m = {}; l.forEach((k, i) => { m[k] = now() - i; }); save(); } };
  }

  G.OrdTrack = { VIEWS, TODO, stage, steps, say, answer, pins };
})(typeof window !== 'undefined' ? window : globalThis);
