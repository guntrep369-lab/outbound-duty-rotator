/**
 * @file roster-calc.js — ค่าช่องในตารางกะ (ก่อนแก้เอง) คิดที่เดียว
 *
 * หน้าตารางกะกับหน้า HR (roster/hr.html) ต้องเห็นช่องเดียวกันทุกช่อง
 * กฎวันหยุด วันโปรฯ และเวลาพิเศษวันสุดท้ายคาบจึงอยู่ไฟล์นี้ไฟล์เดียว
 * ฟังก์ชันรับข้อมูลที่ต้องใช้เป็นพารามิเตอร์ (holidays / extraPro / periods) ไม่อ่านตัวแปรของหน้า
 *
 * ต้องโหลด wms-shifts.js ก่อน · โหลดเป็น classic script เปิดเป็น window.RosterCalc
 */
(function () {
  'use strict';
  var G = typeof window !== 'undefined' ? window : globalThis;

  function pd(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function fd(d) { var y = d.getFullYear(), m = d.getMonth() + 1, dd = d.getDate(); return y + '-' + (m < 10 ? '0' + m : m) + '-' + (dd < 10 ? '0' + dd : dd); }
  function addD(s, n) { var d = pd(s); d.setDate(d.getDate() + n); return fd(d); }

  /** วันเลขเบิ้ล 2/2 ถึง 12/12 (1/1 เป็นวันหยุดปีใหม่อยู่แล้ว) กับวันที่ 15 · 25 · 28 ทุกเดือน */
  function isPro(s) {
    var d = pd(s), day = d.getDate(), m = d.getMonth() + 1;
    return (day === m && m >= 2) || day === 15 || day === 25 || day === 28;
  }
  function isHol(hols, s) { return (hols || []).some(function (h) { return h.date === s; }); }
  function holName(hols, s) { var h = (hols || []).find(function (x) { return x.date === s; }); return h ? h.name : ''; }
  function isXP(xp, s) { return (xp || []).some(function (p) { return p.date === s; }); }

  function sorted(periods) { return (periods || []).slice().sort(function (a, b) { return a.start < b.start ? -1 : 1; }); }
  /** คาบที่กำหนดวันสุดท้ายไว้จบตามนั้น ไม่งั้นจบวันก่อนคาบถัดไป หรือครบ 28 วันถ้าเป็นคาบสุดท้าย · sp = คาบที่เรียงแล้ว */
  function perEnd(p, sp) {
    if (p.end) return p.end;
    var i = sp.findIndex(function (x) { return x.id === p.id; });
    return i + 1 < sp.length ? addD(sp[i + 1].start, -1) : addD(p.start, 27);
  }
  function datesOf(p, sp) { var out = [], e = perEnd(p, sp); for (var c = p.start; c <= e; c = addD(c, 1)) out.push(c); return out; }
  /** คาบล่าสุดที่เริ่มแล้ว ณ วัน today (ลำดับใน sp) */
  function currentIdx(sp, today) { var best = 0; for (var i = 0; i < sp.length; i++) if (sp[i].start <= today) best = i; return best; }

  /** กลุ่ม A/B อยู่กะไหนในคาบ per — groupA = กะของกลุ่ม A */
  function shiftOf(per, group) { return (group === 'A') === (per.groupA === 'morning') ? 'morning' : 'evening'; }
  function groupOf(per, shift) { return (shift === 'morning') === (per.groupA === 'morning') ? 'A' : 'B'; }

  /* กติกาวันสุดท้ายของคาบ: กะที่มี last เข้าเวลาพิเศษวันนั้น (ค่าเริ่มต้น: กะบ่าย 10-19 ยกเว้นคนหยุดเสาร์
     เพราะวันรุ่งขึ้นสลับไปเข้ากะเช้า) กะที่ตั้งใหม่ในแท็บ "กะ" ไม่มีกติกานี้
     lastOf = ค่าช่องของคาบนั้น เช่น "10-19" ('' = ไม่มี) · lastHrs = ช่องของคนนี้วันนี้ใช้เวลาพิเศษไหม */
  function lastOf(def) {
    var SH = G.WmsShifts;
    for (var i = 0; i < SH.IDS.length; i++) { var l = def.shifts[SH.IDS[i]].last; if (l) return SH.hoursLabel(l); }
    return '';
  }
  function lastHrs(v, d, shift, endS, def) {
    var l = def.shifts[shift].last;
    return l && d === endS && v.dayOff !== l.skipOff ? G.WmsShifts.hoursLabel(l) : '';
  }
  /** ค่าช่องตามตาราง — วันหยุดพิเศษ / วันหยุดประจำ = H · วันสุดท้ายคาบของกะที่มีกติกาเวลาพิเศษ = เวลานั้น · นอกนั้น W
   *  v = กลุ่มกับวันหยุด ณ วันนั้น (RosterPeople.at) · endS = วันสุดท้ายของคาบ · def = ค่าตั้งกะของคาบ */
  function avOf(hols, v, d, shift, endS, def) {
    if (isHol(hols, d) || (v.dayOff >= 0 && pd(d).getDay() === v.dayOff)) return 'H';
    return lastHrs(v, d, shift, endS, def) || 'W';
  }

  /**
   * ช่องของคน p วัน d ในกะ shift (กลุ่ม g) — ค่าที่เห็น สีของช่อง มาสาย / OT
   * data = {holidays, extraPro, overrides, late, ot} · ต้องโหลด roster-people.js ก่อน
   * วันที่ p อยู่อีกกลุ่ม (ย้ายกลุ่มกลางคาบ) ได้ {out:true} · วันที่ยังไม่เริ่มงาน / ออกไปแล้ว (start / end) ได้ {out:true, gone:true}
   * cls: cSL/cPL/cVL/cAB ลา-ขาด · cOH/cOW แก้เป็นหยุด/ทำงาน · cH หยุด · cL เวลาวันสุดท้าย · cP วันโปรฯ (ไม่ใช่ OS) · cW
   */
  function cell(data, p, d, shift, endS, def, g, isOS) {
    var RP = G.RosterPeople, v = RP.at(p, d);
    if (!RP.on(p, d)) return { out: true, gone: true, group: v.group, dayOff: v.dayOff };
    if (v.group !== g) return { out: true, group: v.group, dayOff: v.dayOff };
    var k = d + '|' + p.name, ovs = data.overrides || {};
    var hol = isHol(data.holidays, d), off = v.dayOff >= 0 && pd(d).getDay() === v.dayOff;
    var eveL = !!lastHrs(v, d, shift, endS, def), av = avOf(data.holidays, v, d, shift, endS, def);
    var ov = Object.prototype.hasOwnProperty.call(ovs, k) ? ovs[k] : null, dv = ov !== null ? ov : av, lv = RP.isLeave(dv);
    var work = RP.isWork(dv), late = work ? Number((data.late || {})[k]) || 0 : 0, ot = Number((data.ot || {})[k]) || 0;
    var cls = lv ? 'c' + dv : ov !== null ? (ov === 'H' ? 'cOH' : 'cOW') : (hol || off) ? 'cH' : eveL ? 'cL'
      : (!isOS && (isPro(d) || isXP(data.extraPro, d))) ? 'cP' : 'cW';
    return { out: false, v: dv, av: av, ov: ov, leave: lv, work: work, label: lv ? RP.LEAVE[dv].short : dv,
      text: lv ? RP.LEAVE[dv].label : dv, cls: cls, late: late, ot: ot, dayOff: v.dayOff };
  }

  /**
   * คนมาทำงานกะ shift วัน d — นับแบบแถว "มาทำงาน" ในหน้าตารางกะ
   * พนักงาน + OS ประจำ ที่ช่องเป็นวันทำงาน (W / เวลาพิเศษ ไม่ลา ไม่ขาด) + OS เสริม (มาจริง ถ้ายังไม่กรอกใช้ที่ขอ)
   * คืน null ถ้าวันนั้นไม่อยู่ในคาบไหน · extraReq = OS เสริมนับจากที่ขอ เพราะยังไม่มีใครกรอกมาจริง
   */
  function headcount(data, d, shift) {
    var ppl = shiftPeople(data, d, shift);
    if (!ppl) return null;
    var staff = ppl.filter(function (x) { return x.work && !x.os; }).length, os = ppl.filter(function (x) { return x.work && x.os; }).length;
    var e = (data.osExtra || {})[d + '|' + shift] || {}, got = typeof e.got === 'number' ? e.got : null, req = typeof e.req === 'number' ? e.req : null;
    var extra = got !== null ? got : req || 0;
    return { staff: staff, os: os, extra: extra, extraReq: got === null && req !== null, total: staff + os + extra };
  }

  /** คาบที่มีวัน d — {p, endS, def} หรือ null */
  function perAt(data, d) {
    var sp = sorted(data.periods), p = null;
    for (var i = 0; i < sp.length; i++) if (sp[i].start <= d && d <= perEnd(sp[i], sp)) p = sp[i];
    return p ? { p: p, endS: perEnd(p, sp), def: G.WmsShifts.base(data.shiftDefs, p.start) } : null;
  }
  /**
   * คนของกะ shift วัน d (คนที่อยู่กลุ่มของกะนั้นวันนั้น) — [{name, nick, os, work}] พนักงานก่อน แล้ว OS ประจำ
   * work = ช่องเป็นวันทำงาน (ไม่หยุด ไม่ลา ไม่ขาด) · null ถ้าวันนั้นไม่อยู่ในคาบไหน
   */
  function shiftPeople(data, d, shift) {
    var pa = perAt(data, d);
    if (!pa) return null;
    var g = groupOf(pa.p, shift), out = [];
    [[data.employees, false], [data.outsource, true]].forEach(function (L) {
      (L[0] || []).forEach(function (x) {
        if (!x || typeof x.name !== 'string') return;
        var c = cell(data, x, d, shift, pa.endS, pa.def, g, L[1]);
        if (!c.out) out.push({ name: x.name, nick: x.nick || '', os: L[1], work: c.work });
      });
    });
    return out;
  }

  /**
   * บอร์ดรายวัน (มุมมอง "รายวัน" ของหน้าตารางกะ) — วัน d แต่ละกะมีใครมา ใครไม่มา คนพอขั้นต่ำไหม
   * data = ข้อมูลตารางกะ (ใช้ minStaff ด้วย) · null ถ้าวันนั้นไม่อยู่ในคาบไหน
   * คืน {date, hol: ชื่อวันหยุดพิเศษ ('' = ไม่ใช่), pro, last: วันสุดท้ายคาบที่มีเวลาพิเศษ,
   *   shifts: [{id, def: ค่าตั้งกะของวันนั้น (รวมเวลาพิเศษ · def.special), group, min, n: คนมารวม, staff, osr, extra, extraReq, short, req, got, otOs,
   *   come: [{name, nick, os, v, av, edited, late, ot}], away: [...]}]}
   * come = ช่องเป็นวันทำงาน (W / เวลาพิเศษ) · away = หยุด / ลา / ขาด · พนักงานก่อน แล้ว OS ประจำ
   * นับคนแบบเดียวกับแถว "มาทำงาน" ในตาราง (headcount) · วันหยุดพิเศษไม่เตือนว่าคนไม่พอ
   */
  function dayBoard(data, d) {
    var pa = perAt(data, d);
    if (!pa) return null;
    var hol = isHol(data.holidays, d), ms = data.minStaff || {}, dayDef = G.WmsShifts.at(data.shiftDefs, d);
    var num = function (v) { return typeof v === 'number' ? v : null; };
    return {
      date: d, hol: hol ? (holName(data.holidays, d) || 'วันหยุด') : '', pro: isPro(d) || isXP(data.extraPro, d),
      last: d === pa.endS && !!lastOf(pa.def),
      shifts: G.WmsShifts.IDS.map(function (id) {
        var g = groupOf(pa.p, id), come = [], away = [];
        [[data.employees, false], [data.outsource, true]].forEach(function (L) {
          (L[0] || []).forEach(function (x) {
            if (!x || typeof x.name !== 'string') return;
            var c = cell(data, x, d, id, pa.endS, pa.def, g, L[1]);
            if (c.out) return;
            (c.work ? come : away).push({ name: x.name, nick: x.nick || '', os: L[1], v: c.v, av: c.av,
              edited: c.ov !== null, late: c.late, ot: c.ot });
          });
        });
        var hc = headcount(data, d, id), min = typeof ms[id] === 'number' ? ms[id] : null;
        var e = (data.osExtra || {})[d + '|' + id] || {};
        return { id: id, def: dayDef.shifts[id], group: g, min: min, n: hc.total, staff: hc.staff, osr: hc.os,
          extra: hc.extra, extraReq: hc.extraReq, short: min !== null && !hol && hc.total < min,
          req: num(e.req), got: num(e.got), otOs: osOt(e).hours, come: come, away: away };
      }),
    };
  }

  /**
   * "ช่วงนี้มีอะไร" ใต้ตารางกะ / ป้ายในบอร์ดรายวัน — ช่วงวัน from..to (รวมสองวัน) · คืน [{from, to, kind, name, id?}]
   * kind: hol วันหยุดพิเศษ · promo โปรโมชั่นบริษัท · pro วันโปรฯ · event กิจกรรม · day วันสำคัญ (ปฏิทิน ไม่ใช่วันหยุด)
   *       · time เวลากะพิเศษเฉพาะวัน (ตั้งในแท็บ ⏰ กะ) · last วันสุดท้ายคาบ (เวลาพิเศษ) · per เริ่มคาบใหม่ (สลับกะ)
   * events = [{id, from, to, name, kind: 'promo' | 'event'}] หัวหน้าเพิ่มเอง — ช่วงวันคาบเกี่ยว from..to ก็แสดง
   * วันโปรฯ: ที่เพิ่มเอง (extraPro มีชื่อได้) ก่อน ไม่งั้นตามกติกา (เลขเบิ้ล 2.2–12.12 · 15 · 25 · 28)
   * วันสำคัญ = วันที่ตายตัวทุกปี (DAYS) — ช่วงนั้นมีวันหยุดพิเศษอยู่แล้ว (หัวหน้าตั้งไว้) ไม่ขึ้นซ้ำ
   * เรียงตามวันเริ่ม แล้วตามชนิด (วันหยุด → โปรบริษัท → วันโปรฯ → กิจกรรม → วันสำคัญ → วันสุดท้ายคาบ → คาบใหม่)
   */
  var NOTE_ORDER = { hol: 0, promo: 1, pro: 2, event: 3, time: 4, day: 5, last: 6, per: 7 };
  var DAYS = [['01-01', '01-01', 'วันขึ้นปีใหม่'], ['02-14', '02-14', 'วันวาเลนไทน์'], ['04-13', '04-15', 'วันสงกรานต์'],
    ['05-01', '05-01', 'วันแรงงาน'], ['08-12', '08-12', 'วันแม่'], ['12-05', '12-05', 'วันพ่อ'], ['12-10', '12-10', 'วันรัฐธรรมนูญ'],
    ['12-25', '12-25', 'วันคริสต์มาส'], ['12-31', '12-31', 'วันสิ้นปี']];
  function periodNotes(data, from, to) {
    var out = [], sp = sorted(data.periods), SH = G.WmsShifts, xp = data.extraPro || [];
    if (!(from <= to)) return out;
    (data.holidays || []).forEach(function (h) {
      if (h && h.date >= from && h.date <= to) out.push({ from: h.date, to: h.date, kind: 'hol', name: h.name || 'วันหยุดพิเศษ' });
    });
    for (var y = +from.slice(0, 4); y <= +to.slice(0, 4); y++) {
      DAYS.forEach(function (x) {
        var a = y + '-' + x[0], b = y + '-' + x[1];
        if (a > to || b < from || (data.holidays || []).some(function (h) { return h && h.date >= a && h.date <= b; })) return;
        out.push({ from: a, to: b, kind: 'day', name: x[2] });
      });
    }
    (data.events || []).forEach(function (e) {
      if (!e || typeof e.from !== 'string' || typeof e.name !== 'string' || !e.name.trim()) return;
      var t = typeof e.to === 'string' && e.to >= e.from ? e.to : e.from;
      if (e.from <= to && t >= from) out.push({ from: e.from, to: t, kind: e.kind === 'event' ? 'event' : 'promo', name: e.name.trim(), id: e.id });
    });
    SH.days(data.shiftDefs).forEach(function (o) {
      if (o.day > to || o.to < from) return;
      var base = SH.base(data.shiftDefs, o.day);
      out.push({ from: o.day, to: o.to, kind: 'time', name: SH.IDS.filter(function (id) { return o.shifts[id]; }).map(function (id) {
        return base.shifts[id].name + ' ' + SH.timeText(o.shifts[id]);
      }).join(' · ') + (o.why ? ' · ' + o.why : '') });
    });
    for (var d = from; d <= to; d = addD(d, 1)) {
      var x = xp.filter(function (p) { return p && p.date === d; })[0];
      if (x) out.push({ from: d, to: d, kind: 'pro', name: x.name || 'วันโปรฯ ที่เพิ่มเอง' });
      else if (isPro(d)) {
        var dd = pd(d), m = dd.getMonth() + 1, day = dd.getDate();
        out.push({ from: d, to: d, kind: 'pro', name: day === m ? 'วันเลขเบิ้ล ' + m + '.' + m : 'วันโปรฯ วันที่ ' + day });
      }
      for (var i = 0; i < sp.length; i++) {
        var def = SH.base(data.shiftDefs, sp[i].start), lt = lastOf(def);
        if (d === perEnd(sp[i], sp) && lt) out.push({ from: d, to: d, kind: 'last', name: 'วันสุดท้ายคาบ · เวลาพิเศษ ' + lt });
        if (d === sp[i].start && i > 0) out.push({ from: d, to: d, kind: 'per', name: 'เริ่มคาบใหม่ · กลุ่ม A ' + def.shifts[sp[i].groupA === 'evening' ? 'evening' : 'morning'].name +
          ' · กลุ่ม B ' + def.shifts[sp[i].groupA === 'evening' ? 'morning' : 'evening'].name });
      }
    }
    return out.sort(function (a, b) { return a.from < b.from ? -1 : a.from > b.from ? 1 : NOTE_ORDER[a.kind] - NOTE_ORDER[b.kind]; });
  }
  /**
   * OS เสริมที่ควรขอ วัน d กะ shift = ขั้นต่ำ − คนที่มาตามตาราง (พนักงาน + OS ประจำ ไม่นับ OS เสริม)
   * คืน {base: คนตามตาราง, min, hol, need} · need = null ถ้ายังไม่ตั้งขั้นต่ำ หรือวันหยุดพิเศษ (ทั้งทีมหยุด)
   * null ถ้าวันนั้นไม่อยู่ในคาบไหน — ใช้ในหน้าต่าง "วางแผน OS เสริม" (ปุ่มเติมตามที่ขาด)
   */
  function oxNeed(data, d, shift) {
    var hc = headcount(data, d, shift);
    if (!hc) return null;
    var ms = data.minStaff || {}, min = typeof ms[shift] === 'number' ? ms[shift] : null, hol = isHol(data.holidays, d);
    var base = hc.staff + hc.os;
    return { base: base, min: min, hol: hol, need: min === null || hol ? null : Math.max(0, min - base) };
  }

  /**
   * ⚠ ตรวจตารางล่วงหน้า — จุดที่หัวหน้าควรแก้ก่อนถึงวันจริง ช่วง from .. from + days − 1
   * คืน [{k, ...}] เรียงตามชนิด (สำคัญก่อน) แล้วตามวัน:
   *  short {d, sh, n, min, miss} กะคนไม่ถึงขั้นต่ำ — นับแบบแถว "คนมาทำงาน" (รวม OS เสริมที่ขอ / มาจริง) · วันหยุดพิเศษไม่เตือน
   *  run   {d, from, to, n, name, nick, os} ทำงานติดกันเกิน 6 วัน (ไม่ได้หยุดเลย 7 วันขึ้นไป — กฎหมายแรงงานให้หยุด
   *        อย่างน้อย 1 วันทุกสัปดาห์) · d = วันที่ 7 ที่ทำติดกัน (ไม่ก่อน from) · from..to = ช่วงที่ทำติดกันทั้งหมด
   *        นับย้อนก่อน from / เลยช่วงไปข้างหน้าได้ เพื่อให้จำนวนวันจริง · OS ประจำที่ไม่มีวันหยุดประจำ (บริษัท OS จัดเอง) ไม่ตรวจ
   *  noper {d} วันแรกในช่วงที่เลยคาบสุดท้ายไปแล้ว — ยังไม่ได้เพิ่มคาบถัดไป ตารางหลังวันนั้นว่าง
   *  nomin {sh} ยังไม่ตั้งคนขั้นต่ำของกะนี้ — ระบบจึงเตือนคนไม่พอไม่ได้
   */
  var CK_ORDER = { short: 0, run: 1, noper: 2, nomin: 3 }, RUN_MAX = 6;
  /** p ทำงานวัน d ไหม — null = ไม่รู้ (นอกคาบ / OS ไม่มีวันหยุดประจำ) นับเป็นช่วงขาดตอน */
  function workOn(data, p, d, isOS) {
    var pa = perAt(data, d);
    if (!pa) return null;
    var v = G.RosterPeople.at(p, d);
    if ((isOS && !(v.dayOff >= 0)) || !G.RosterPeople.on(p, d)) return null;
    return cell(data, p, d, shiftOf(pa.p, v.group), pa.endS, pa.def, v.group, isOS).work;
  }
  function checkAhead(data, from, days) {
    var out = [], to = addD(from, days - 1), ms = data.minStaff || {}, IDS = G.WmsShifts.IDS, sp = sorted(data.periods);
    if (!sp.length) return out;
    for (var d = from; d <= to; d = addD(d, 1)) {
      if (isHol(data.holidays, d)) continue;
      IDS.forEach(function (id) {
        var min = typeof ms[id] === 'number' ? ms[id] : null, hc = min === null ? null : headcount(data, d, id);
        if (hc && hc.total < min) out.push({ k: 'short', d: d, sh: id, n: hc.total, min: min, miss: min - hc.total });
      });
    }
    var back = addD(from, -2 * RUN_MAX), ahead = addD(to, RUN_MAX);
    [[data.employees, false], [data.outsource, true]].forEach(function (L) {
      (L[0] || []).forEach(function (x) {
        if (!x || typeof x.name !== 'string') return;
        var n = 0, start = '', prev = '';
        var done = function () {
          var seventh = n > RUN_MAX ? addD(start, RUN_MAX) : '';
          if (seventh && seventh <= to && prev >= from) {
            out.push({ k: 'run', d: seventh < from ? from : seventh, from: start, to: prev, n: n, name: x.name, nick: x.nick || '', os: L[1] });
          }
          n = 0;
        };
        for (var c = back; c <= ahead; c = addD(c, 1)) {
          if (workOn(data, x, c, L[1])) { if (!n) start = c; n++; prev = c; } else if (n) done();
        }
        if (n) done();
      });
    });
    var lastEnd = perEnd(sp[sp.length - 1], sp);
    if (lastEnd < to) out.push({ k: 'noper', d: lastEnd < from ? from : addD(lastEnd, 1) });
    IDS.forEach(function (id) { if (typeof ms[id] !== 'number') out.push({ k: 'nomin', sh: id }); });
    return out.sort(function (a, b) {
      return CK_ORDER[a.k] - CK_ORDER[b.k] || (a.d || '').localeCompare(b.d || '') || IDS.indexOf(a.sh) - IDS.indexOf(b.sh) || 0;
    });
  }
  /**
   * แถวชีต HR ของวัน d — แยกกะ แถวละกะ ตามลำดับกะ (เช้า บ่าย) · null ถ้าวันนั้นไม่อยู่ในคาบไหน
   * แผนก (B) = dept + ชื่อกะสั้น เช่น "Outbound เช้า" / "Outbound บ่าย" — ตรงกับตัวเลือกในชีต HR
   * ลำดับคอลัมน์ตามชีต (hrCells): A วันที่ · B แผนก · C พนักงานประจำที่มา · D OS ประจำที่มา · E OS เสริมขอ ·
   * F OS เสริมมาจริง · G เหตุผลเรียก OS เสริม · H รายละเอียด (ถ้าเลือก อื่นๆ) ·
   * I OT พนักงานประจำ (ชม.) · J คนทำ OT พนักงาน · K OT Outsource (ชม. — OS ประจำ + OS เสริม) · L คนทำ OT Outsource
   * คนมานับแบบเดียวกับแถว "มาทำงาน" (headcount) · OT แบ่งกะแบบเดียวกับสมุดกะ (otOf — ตามกลุ่มวันนั้น
   * เว้นแต่หัวหน้ากะอื่นกรอกให้) · miss = ขอ OS เสริมไว้แต่ยังไม่ใส่มาจริง → got เป็น null (ช่อง F ว่าง ไม่เดาตัวเลขให้ HR)
   * G เหตุผล (hrWhy) · H รายละเอียดเมื่อเลือกตัวเลือกที่มีคำว่า "อื่น" (osExtra.whyNote)
   */
  var HR_SH = { morning: 'เช้า', evening: 'บ่าย' };
  /** วันนี้นับเป็นวันโปรไหม (เลือกเหตุผล G) — วันโปรฯ ตามกติกา / ที่เพิ่มเอง / โปรบริษัท (events kind promo) */
  function proDay(data, d) {
    return isPro(d) || isXP(data.extraPro, d) || (data.events || []).some(function (e) {
      return e && e.kind !== 'event' && typeof e.from === 'string' && e.from <= d && (typeof e.to === 'string' && e.to >= e.from ? e.to : e.from) >= d;
    });
  }
  /**
   * เหตุผลช่อง G ของกะ — ตัวเลือกมาจาก data.hrWhy = [{t: ข้อความตรงกับ dropdown ในชีต HR, n: ใช้วันปกติ, p: ใช้วันโปร}]
   * กะนี้ไม่มี OS เสริม (ไม่ได้ขอ ไม่มีมา) = ว่าง · หัวหน้าเลือกเองไว้ (osExtra.why) ใช้ค่านั้น ('-' = ไม่ใส่)
   * ไม่งั้นเลือกให้: วันโปร → ตัวที่ติ๊กวันโปร (ไม่มีใช้ตัววันปกติ) · วันอื่น → ตัวที่ติ๊กวันปกติ · คืน {t, auto}
   */
  function hrWhy(data, d, e, has) {
    if (typeof e.why === 'string' && e.why) return { t: e.why === '-' ? '' : e.why, auto: false };
    if (!has) return { t: '', auto: false };
    var L = (Array.isArray(data.hrWhy) ? data.hrWhy : []).filter(function (x) { return x && typeof x.t === 'string' && x.t; });
    var n = L.filter(function (x) { return x.n; })[0], p = L.filter(function (x) { return x.p; })[0];
    var x = proDay(data, d) ? p || n : n;
    return { t: x ? x.t : '', auto: true };
  }
  function hrDay(data, d, dept) {
    if (!perAt(data, d)) return null;
    var X = data.osExtra || {}, num = function (v) { return typeof v === 'number' ? v : null; };
    var sum = function (L) { return r2(L.reduce(function (a, x) { return a + x.h; }, 0)); };
    return G.WmsShifts.IDS.map(function (id) {
      var hc = headcount(data, d, id), e = X[d + '|' + id] || {}, q = num(e.req), g = num(e.got), o = otOf(data, d, id);
      var st = o.people.filter(function (x) { return !x.os; }), os = o.people.filter(function (x) { return x.os; });
      var w = hrWhy(data, d, e, !!q || !!g), note = typeof e.whyNote === 'string' ? e.whyNote.trim() : '';
      return { date: d, shift: id, dept: (dept || 'Outbound') + ' ' + (HR_SH[id] || id), staff: hc.staff, osr: hc.os,
        req: q || 0, got: g !== null ? g : q ? null : 0, miss: g === null && !!q,
        why: w.t, whyAuto: w.auto, whyNote: w.t.indexOf('อื่น') >= 0 ? note : '',
        otStaffH: sum(st), otStaffN: st.length, otOsH: r2(sum(os) + o.os.hours), otOsN: os.length + o.os.people };
    });
  }
  /** ช่อง A–L ของแถวชีต HR ตามลำดับในชีต */
  function hrCells(r) {
    return [r.date, r.dept, r.staff, r.osr, r.req, r.got === null ? '' : r.got, r.why || '', r.whyNote || '', r.otStaffH, r.otStaffN, r.otOsH, r.otOsN];
  }
  /** หลายแถว (แถวละกะ) เป็นข้อความคั่นแท็บ — วางในชีตแล้วลงช่อง A–L ของแต่ละแถวเอง (ไม่มีหัวตาราง) */
  function hrTsv(rows) {
    return rows.map(function (r) {
      return hrCells(r).map(function (v) { return String(v).replace(/[\t\r\n]+/g, ' '); }).join('\t');
    }).join('\n');
  }

  function r2(v) { return Math.round(v * 100) / 100; }
  /**
   * OT ของ OS เสริม — osExtra['วัน|กะ'].ot = [{name, n: 1, h}] ใส่ชื่อทีละคน · [{n: กี่คน, h}] กลุ่มแบบเก่า (ไม่มีชื่อ)
   * แถวที่มีชื่อเก็บ n: 1 ไว้ด้วย — ที่ยังอ่านแบบเก่า (หน้า HR ผ่านฐานข้อมูล / roster-api.gs / แอปรุ่นเก่า) นับเป็น 1 คน × ชม. ได้ถูก
   * คืน {names:[{name, h}], groups:[{n, h}], people, hours} เฉพาะแถวที่ตัวเลขถูก
   */
  function osOt(entry) {
    var names = [], groups = [];
    (entry && Array.isArray(entry.ot) ? entry.ot : []).forEach(function (x) {
      if (!x || typeof x.h !== 'number' || !(x.h > 0)) return;
      var nm = typeof x.name === 'string' ? x.name.trim() : '';
      if (nm) names.push({ name: nm, h: x.h });
      else if (typeof x.n === 'number' && x.n > 0) groups.push({ n: x.n, h: x.h });
    });
    var gp = groups.reduce(function (a, x) { return a + x.n; }, 0), gh = groups.reduce(function (a, x) { return a + x.n * x.h; }, 0);
    return { names: names, groups: groups, people: names.length + gp, hours: r2(names.reduce(function (a, x) { return a + x.h; }, gh)) };
  }
  /** OT OS เสริมเป็นข้อความสั้น — "สมชาย 3 · มานี 2.5 · 2 คน × 3" (ชั่วโมง) */
  function osOtText(o) {
    return o.names.map(function (x) { return x.name + ' ' + x.h; })
      .concat(o.groups.map(function (g) { return g.n + ' คน × ' + g.h; })).join(' · ');
  }
  /**
   * OT ของกะ shift วัน d — พนักงาน / OS ประจำรายคน (ot['วัน|ชื่อ'] ชั่วโมง) กับ OS เสริม (osExtra)
   * คนเป็นของกะตามกลุ่มวันนั้น เว้นแต่หัวหน้ากะไหนกรอกให้ในสมุดกะ (osExtra['วัน|กะ'].otWho[ชื่อ] = คนกรอก)
   * เช่นคนกะเช้าอยู่ต่อช่วงกะบ่าย หัวหน้ากะบ่ายกรอก — นับเป็น OT ของกะบ่าย
   * คืน {people:[{name, nick, os, h, by}], staffH, os:{names, groups, people, hours}, total, note, by, at}
   */
  function otOf(data, d, shift) {
    var X = data.osExtra || {}, ids = G.WmsShifts.IDS, e = X[d + '|' + shift] || {}, pa = perAt(data, d), out = [];
    var who = function (id) { var w = (X[d + '|' + id] || {}).otWho; return w && typeof w === 'object' ? w : {}; };
    [[data.employees, false], [data.outsource, true]].forEach(function (L) {
      (L[0] || []).forEach(function (x) {
        if (!x || typeof x.name !== 'string' || !G.RosterPeople.on(x, d)) return;
        var h = Number((data.ot || {})[d + '|' + x.name]) || 0;
        if (h <= 0) return;
        var mine = who(shift)[x.name], other = ids.some(function (id) { return id !== shift && who(id)[x.name]; });
        var own = mine || (!other && pa && shiftOf(pa.p, G.RosterPeople.at(x, d).group) === shift);
        if (own) out.push({ name: x.name, nick: x.nick || '', os: L[1], h: h, by: typeof mine === 'string' ? mine : '' });
      });
    });
    var staffH = r2(out.reduce(function (a, x) { return a + x.h; }, 0)), os = osOt(e);
    return { people: out, staffH: staffH, os: os, total: r2(staffH + os.hours),
      note: typeof e.otNote === 'string' ? e.otNote : '', by: e.otBy || '', at: e.otAt || 0 };
  }
  /** ช่อง osExtra ที่ไม่เหลืออะไร — ลบ key ทิ้งได้ (ขอ / มาจริง / OT OS เสริม / หมายเหตุ / คนกรอก OT / เหตุผล HR) */
  function oxEmpty(e) {
    if (!e || typeof e !== 'object') return true;
    var w = e.otWho && typeof e.otWho === 'object' ? Object.keys(e.otWho).length : 0;
    return e.req === undefined && e.got === undefined && !(Array.isArray(e.ot) && e.ot.length) && !e.otNote && !w && !e.why && !e.whyNote;
  }

  G.RosterCalc = {
    pd: pd, fd: fd, addD: addD, isPro: isPro, isHol: isHol, holName: holName, isXP: isXP,
    sorted: sorted, perEnd: perEnd, datesOf: datesOf, currentIdx: currentIdx,
    shiftOf: shiftOf, groupOf: groupOf, lastOf: lastOf, lastHrs: lastHrs, avOf: avOf, cell: cell, headcount: headcount,
    perAt: perAt, shiftPeople: shiftPeople, dayBoard: dayBoard, periodNotes: periodNotes, oxNeed: oxNeed, checkAhead: checkAhead, proDay: proDay, hrWhy: hrWhy, hrDay: hrDay, hrCells: hrCells, hrTsv: hrTsv, osOt: osOt, osOtText: osOtText, otOf: otOf, oxEmpty: oxEmpty,
  };
})();
