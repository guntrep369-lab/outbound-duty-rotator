/**
 * @file roster-phone.js — ตารางกะบนมือถือ (จอ ≤ 600px): พนักงาน · การลา · คาบ · KPI เป็นแถว · จอใหญ่ใช้ตารางใน index.html เหมือนเดิม
 *
 *   people  1 คน = 1 แถว แตะ = แผ่นแก้ (ปุ่มลบอยู่ในแผ่น ไม่อยู่ข้างแถวให้กดโดน)
 *   leave   ขึ้นเฉพาะคนที่มีลา / ขาด / สาย / OT เดือนนี้ · ที่เหลือพับรวมไว้แถวเดียว
 *   periods คาบที่เดินอยู่ + คาบหน้า · คาบที่จบแล้วพับไว้
 *   kpi     ใครกรอกแล้ว ใครยัง แตะแล้วกรอกทีละคน — ออกจากช่องไหนช่องนั้นบันทึกเลย
 * ฟังก์ชันคืน HTML อย่างเดียว ไม่แตะหน้าจอ
 *
 *   var PH = RosterPhone({ esc })   · tests: src/data/team-roster-phone.test.js
 */
(function (G) {
  'use strict';
  var GO = '<svg class="mm-go" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
  /** ชื่อ KPI แบบสั้น — ช่องบนมือถือแคบ */
  var KPI_TH = { pickRate: 'หยิบ / ชม.', packRate: 'แพ็ค / ชม.', cycleTime: 'เวลาต่อออเดอร์', otd: 'ส่งตรงเวลา', accuracy: 'หยิบถูก', retRate: 'คืนเพราะคลังผิด', otRate: 'OT', attend: 'มาทำงาน' };
  var UNIT = { 'orders/hr': 'ออเดอร์', 'กล่อง/hr': 'กล่อง' };

  /** ตัวเลขที่พิมพ์ — ตัดลูกน้ำ / % / ช่องว่างออก · ว่าง = '' · ไม่ใช่ตัวเลข = null */
  function num(s) {
    s = String(s == null ? '' : s).replace(/[,%\s]/g, '');
    if (!s) return '';
    return /^-?(\d+\.?\d*|\.\d+)$/.test(s) ? parseFloat(s) : null;
  }

  /** สรุปของคนหนึ่ง: m = ช่องที่ต้องกรอกเองแล้วกี่ช่อง จาก of · p ผ่าน จาก n ที่มีค่า · full = กรอกเองครบ */
  function kpiSum(r) {
    var hand = r.vals.filter(function (v) { return !v.calc; }), has = r.vals.filter(function (v) { return v.pass !== null; });
    var m = hand.filter(function (v) { return v.v !== null; }).length;
    return { m: m, of: hand.length, full: m === hand.length, n: has.length, p: has.filter(function (v) { return v.pass; }).length, bad: has.filter(function (v) { return !v.pass; }) };
  }
  /** คนถัดไปที่ยังกรอกไม่ครบ (วนกลับไปต้นรายชื่อ) · ไม่มีแล้ว = '' */
  function kpiNext(rows, name) {
    var i = rows.map(function (r) { return r.name; }).indexOf(name);
    for (var k = 1; k < rows.length; k++) { var r = rows[(i + k) % rows.length]; if (r.name !== name && !kpiSum(r).full) return r.name; }
    return '';
  }

  function make(C) {
    var esc = C.esc;
    function nm(b, sub) { return '<span class="mm-nm"><b>' + b + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</span>'; }

    /* ── พนักงาน / OS ประจำ ── groups = [{title, count?, list:[{i, name, nick, off, note, gone?}]}] · fn = editEmp | editOS
       count = ข้อความจำนวนคน (ไม่ใส่ = "n คน") · gone = ออกไปแล้ว (จางลง) */
    function people(groups, fn) {
      return groups.filter(function (g) { return g.list.length; }).map(function (g) {
        return '<div class="mm-day">' + g.title + ' · ' + (g.count || g.list.length + ' คน') + '</div><div class="mm-list">' + g.list.map(function (p) {
          return '<div class="mm-it' + (p.gone ? ' p-gone' : '') + '"><button type="button" class="mm-tap" onclick="' + fn + '(' + (+p.i) + ')">' +
            nm(esc(p.nick || p.name), (p.nick ? esc(p.name) : '') + (p.note || '')) +
            '<span class="mm-qt"><span>' + (p.off ? 'หยุด ' + esc(p.off) : 'ไม่มีวันหยุดประจำ') + '</span></span>' + GO + '</button></div>';
        }).join('') + '</div>';
      }).join('');
    }

    /* ── การลา ── rows = [{nick, days:[{d, c, label}], parts:[ข้อความ], yr}] */
    function leave(rows) {
      var has = rows.filter(function (r) { return r.parts.length; }), rest = rows.filter(function (r) { return !r.parts.length; });
      var h = has.length ? '<div class="mm-list">' + has.map(function (r) {
        return '<div class="mm-it">' + nm(esc(r.nick), r.parts.map(esc).join(' · ') + (r.yr ? ' · ลาทั้งปี ' + r.yr + ' วัน' : '')) +
          (r.days.length ? '<span class="lv-dd">' + r.days.map(function (d) { return '<span class="lv-day c' + esc(d.c) + '" title="' + esc(d.label) + '">' + d.d + '</span>'; }).join('') + '</span>' : '') + '</div>';
      }).join('') + '</div>' : '<div class="mm-list"><div class="mm-it"><span class="mm-nm"><small>เดือนนี้ยังไม่มีใครลา ขาด สาย หรือมี OT</small></span></div></div>';
      if (has.length && rest.length) h += '<details class="mm-rest"><summary>ไม่มีรายการเดือนนี้ ' + rest.length + ' คน</summary><p>' +
        rest.map(function (r) { return esc(r.nick) + (r.yr ? ' <small>(ลาทั้งปี ' + r.yr + ')</small>' : ''); }).join(' · ') + '</p></details>';
      return h;
    }

    /* ── คาบ ── rows = [{id, from, to, days, a, b, past, now, gap}] เรียงวันแล้ว */
    function periods(rows) {
      function one(p) {
        return '<div class="mm-it' + (p.now ? ' per-now' : '') + '"><button type="button" class="mm-tap" onclick="editPer(' + (+p.id) + ')">' +
          nm(esc(p.from) + ' – ' + esc(p.to), (p.now ? '<em class="ok">ตอนนี้</em> · ' : '') + p.days + ' วัน · A ' + esc(p.a) + ' · B ' + esc(p.b)) + GO + '</button></div>' +
          (p.gap ? '<div class="per-gap">⚠ ' + esc(p.gap) + '</div>' : '');
      }
      var old = rows.filter(function (p) { return p.past; }), cur = rows.filter(function (p) { return !p.past; });
      return (cur.length ? '<div class="mm-list">' + cur.map(one).join('') + '</div>' : '') +
        (old.length ? '<details class="mm-rest"' + (cur.length ? '' : ' open') + '><summary>คาบที่จบแล้ว ' + old.length + ' คาบ</summary><div class="mm-list">' + old.slice().reverse().map(one).join('') + '</div></details>' : '');
    }

    /* ── KPI ── rows = [{name, nick, vals:[{key, unit, goal, v, txt, pass, calc, auto}]}]
       calc = KPI ที่ระบบคิดให้ได้ (ไม่บังคับกรอก) · auto = ค่าที่คิดได้ (ช่องว่าง = ใช้ค่านี้) */
    function kpiHead(r, open) {
      var s = kpiSum(r), sub, right;
      if (!s.m && !open) { sub = 'ยังไม่กรอก'; right = '<span class="kp-go">กรอก</span>'; }
      else if (!s.full) { sub = '<em class="warn">กรอกแล้ว ' + s.m + ' จาก ' + s.of + ' ช่อง</em>'; right = ''; }
      else {
        sub = 'ผ่าน ' + s.p + ' จาก ' + s.n + (s.bad.length ? ' · <em class="bad">ไม่ผ่าน</em> ' + s.bad.map(function (v) { return esc(KPI_TH[v.key] || v.key); }).join(', ') : '');
        right = '<span class="mm-qt"><b class="' + (s.p / s.n >= 0.8 ? 'kp-ok' : 'kp-bad') + '">' + Math.round(s.p / s.n * 100) + '%</b></span>';
      }
      return '<button type="button" class="mm-tap" data-kp="' + esc(r.name) + '" aria-expanded="' + !!open + '">' + nm(esc(r.nick || r.name), sub) + right + GO + '</button>';
    }
    function kpiMark(v) { return v.pass === null ? '' : v.pass ? 'ok' : 'bad'; }
    function kpiForm(r, more) {
      return '<form class="kp-f" data-kpf="' + esc(r.name) + '">' + r.vals.map(function (v) {
        var by = v.v === null && v.auto !== null && v.auto !== undefined;
        return '<label class="' + kpiMark(v) + '"><span>' + esc(KPI_TH[v.key] || v.key) + ' <small>' + esc(v.goal) + '</small></span>' +
          '<span class="kp-i"><input type="text" inputmode="decimal" enterkeyhint="next" autocomplete="off" data-kk="' + esc(v.key) + '" value="' + (v.v === null ? '' : esc(v.v)) + '" placeholder="' + (by ? 'คิดให้ ' + esc(v.auto) : '') + '">' +
          '<i>' + esc(UNIT[v.unit] || v.unit) + '</i></span></label>';
      }).join('') + '<button type="submit" class="kp-save">' + (more ? 'บันทึก แล้วไปคนถัดไป' : 'บันทึก') + '</button></form>';
    }
    function kpiTop(rows) {
      var full = rows.filter(function (r) { return kpiSum(r).full; }).length, n = 0, p = 0;
      rows.forEach(function (r) { var s = kpiSum(r); n += s.n; p += s.p; });
      return '<b>กรอกครบ ' + full + ' จาก ' + rows.length + ' คน</b>' + (n ? '<span>ทั้งทีมผ่าน ' + Math.round(p / n * 100) + '%</span>' : '');
    }
    function kpi(rows, open) {
      if (!rows.length) return '<div class="mm-list"><div class="mm-it"><span class="mm-nm"><small>ยังไม่มีพนักงาน — เพิ่มในแท็บพนักงาน</small></span></div></div>';
      return '<div class="kp-top">' + kpiTop(rows) + '</div><div class="mm-list">' + rows.map(function (r) {
        var o = r.name === open;
        return '<div class="mm-it' + (o ? ' kp-open' : '') + '">' + kpiHead(r, o) + (o ? kpiForm(r, !!kpiNext(rows, r.name)) : '') + '</div>';
      }).join('') + '</div>';
    }
    return { people: people, leave: leave, periods: periods, kpi: kpi, kpiHead: kpiHead, kpiTop: kpiTop, kpiMark: kpiMark };
  }
  make.num = num; make.kpiSum = kpiSum; make.kpiNext = kpiNext; make.KPI_TH = KPI_TH;
  G.RosterPhone = make;
})(typeof window !== 'undefined' ? window : globalThis);
