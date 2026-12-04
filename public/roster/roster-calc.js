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
   * วันที่ p อยู่อีกกลุ่ม (ย้ายกลุ่มกลางคาบ) ได้ {out:true}
   * cls: cSL/cPL/cVL/cAB ลา-ขาด · cOH/cOW แก้เป็นหยุด/ทำงาน · cH หยุด · cL เวลาวันสุดท้าย · cP วันโปรฯ (ไม่ใช่ OS) · cW
   */
  function cell(data, p, d, shift, endS, def, g, isOS) {
    var RP = G.RosterPeople, v = RP.at(p, d);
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
    var sp = sorted(data.periods), p = null;
    for (var i = 0; i < sp.length; i++) if (sp[i].start <= d && d <= perEnd(sp[i], sp)) p = sp[i];
    if (!p) return null;
    var endS = perEnd(p, sp), def = G.WmsShifts.at(data.shiftDefs, p.start), g = groupOf(p, shift);
    var n = function (list, isOS) {
      return (list || []).filter(function (x) { var c = cell(data, x, d, shift, endS, def, g, isOS); return !c.out && c.work; }).length;
    };
    var staff = n(data.employees, false), os = n(data.outsource, true);
    var e = (data.osExtra || {})[d + '|' + shift] || {}, got = typeof e.got === 'number' ? e.got : null, req = typeof e.req === 'number' ? e.req : null;
    var extra = got !== null ? got : req || 0;
    return { staff: staff, os: os, extra: extra, extraReq: got === null && req !== null, total: staff + os + extra };
  }

  G.RosterCalc = {
    pd: pd, fd: fd, addD: addD, isPro: isPro, isHol: isHol, holName: holName, isXP: isXP,
    sorted: sorted, perEnd: perEnd, datesOf: datesOf, currentIdx: currentIdx,
    shiftOf: shiftOf, groupOf: groupOf, lastOf: lastOf, lastHrs: lastHrs, avOf: avOf, cell: cell, headcount: headcount,
  };
})();
