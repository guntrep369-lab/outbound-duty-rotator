/**
 * @file fuel-phone.js — เติมน้ำมันบนมือถือของหัวหน้า / คนตรวจ (จอ ≤ 600px) · จอใหญ่ใช้ตารางใน index.html เหมือนเดิม
 *
 *   today  เช้านี้ใครไป / ใครเป็นเวร (แถบเดียว)
 *   waits  รอตรวจ อยู่บนสุด ตรวจ / แก้ได้จากแถว
 *   cal    ปฏิทิน 7 ช่อง เห็นทั้งรอบในจอเดียว (แทนตาราง 31 วันที่ต้องปัดข้าง) · เลือกดูทีละคนได้
 *   day    วันที่มีหลายคนไป: เลือกว่าจะแก้ของใคร
 *   list   รายการของรอบ 1 รายการ = 1 แถว แตะ = แก้ · docs เอกสาร 1 คน = 1 แถว แตะ = ดู · logs ประวัติแก้ไข แบ่งตามวัน
 * ฟังก์ชันคืน HTML อย่างเดียว ไม่แตะหน้าจอ — ปุ่มใช้ data-* ชุดเดียวกับตารางบนคอม (ตัวฟังคลิกใน index.html ใช้ร่วมกัน)
 *
 *   var PH = FuelPhone({ esc, nick, flagText, isBoss })   · tests: src/data/team-fuel-phone.test.js
 */
(function (G) {
  'use strict';
  var F = G.TeamFuel;
  var GO = '<svg class="mm-go" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
  var LG = [['go', 'ไป'], ['late', 'เกินเวลา'], ['wait', 'รอตรวจ'], ['boss', 'หัวหน้าแก้ / แทน'], ['nc', 'ไม่นับวัน'], ['hol', 'วันหยุด']];
  /** จันทร์ = ช่องแรก */
  function col(d) { return (F.dow(d) + 6) % 7; }

  function make(C) {
    var esc = C.esc;
    function nm(name, sub) { return '<span class="mm-nm"><b>' + name + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</span>'; }
    function key(r) { return r.day + '|' + esc(r.emp); }
    function tagOf(r) { var t = F.tone(r); return '<span class="tag ' + (t === 'nc' ? 'mute' : t === 'wait' ? 'warn' : t === 'late' ? 'bad' : t === 'boss' ? 'info' : 'ok') + '">' + esc(t === 'wait' ? 'รอตรวจ' : F.toneText(r)) + '</span>'; }
    function tm(r) { return r.arr_at + (r.ret_at ? ' – ' + r.ret_at : ' · ไม่มีเวลากลับ'); }
    /** เหตุผลข้อเดียวไม่ต้องบอกว่าของช่วงไหน (ป้ายบอกอยู่แล้ว) */
    function whys(r) {
      var two = r.arr_why && r.ret_why;
      return [r.arr_why ? (two ? 'ถึงปั๊ม: ' : 'เหตุผล: ') + r.arr_why : '', r.ret_why ? (two ? 'กลับคลัง: ' : 'เหตุผล: ') + r.ret_why : '', r.counted === false && r.nc_why ? 'ไม่นับ: ' + r.nc_why : ''].filter(Boolean);
    }

    /** recs = รายการของวันนี้ · D = TeamFuel.duty · late = เลยเวลา late_at แล้ว */
    function today(recs, D, late, lateAt) {
      var on = D && D.goes.length ? 'เวร ' + D.goes.map(function (x) { return x.nick; }).join(' · ') : D ? D.shift.name : 'ยังไม่มีตารางกะในเครื่องนี้';
      var cls = '', big, small = 'เช้านี้ · ' + on;
      if (recs.length) big = recs.map(function (r) { return C.nick(r.emp) + ' ถึงปั๊ม ' + r.arr_at + (r.ret_at ? ' กลับ ' + r.ret_at : ' ยังไม่กลับคลัง'); }).join(' · ');
      else if (D && D.nobody && D.list.length) {
        cls = ' bad'; big = 'ยังไม่มีคนไปเติม จัดคนด้วย';
        small = 'เช้านี้ · ' + D.shift.name + 'ไม่มีใครมา' + (D.absent.length ? ' (' + D.absent.map(function (x) { return x.nick + ' ' + x.label; }).join(' · ') + ')' : '');
      } else { cls = late ? ' warn' : ''; big = late ? 'เลย ' + lateAt + ' ยังไม่มีใครกด' : 'ยังไม่มีใครกด'; }
      return '<div class="fp-now' + cls + '"><small>' + esc(small) + '</small><b>' + esc(big) + '</b></div>';
    }

    function waits(list) {
      if (!list.length) return '<div class="fp-now ok"><b>✓ ไม่มีรายการรอตรวจ</b></div>';
      return '<div class="fp-card"><div class="fp-h"><b>รอตรวจ</b><span class="tag warn">' + list.length + '</span><span class="sp"></span>' +
        (C.isBoss() && list.length > 1 ? '<button type="button" class="btn fp-all" data-rv="all">ตรวจทั้งหมด</button>' : '') + '</div>' +
        list.map(function (r) {
          var w = whys(r).map(esc).join(' · ');
          return '<div class="mm-it">' + nm(esc(C.nick(r.emp)) + ' <i>· ' + esc(F.dayText(r.day)) + (r.sub ? ' · แทน' + esc(C.nick(r.sub)) : '') + '</i>',
            esc(tm(r)) + (C.flagText(r) ? ' · <em class="warn">' + esc(C.flagText(r)) + '</em>' : '') + (w ? ' · ' + w : '')) +
            (C.isBoss() ? '<button type="button" class="btn" data-ed="' + key(r) + '">แก้</button><button type="button" class="btn pri" data-rv="' + key(r) + '">✓ ตรวจ</button>' : '') + '</div>';
        }).join('') + '</div>';
    }

    /**
     * o = {cyc, cur (รอบปัจจุบัน), first (รอบเก่าสุดที่ย้อนได้), recs (ของรอบ), T (tally), emp ('' = ทุกคน), today, hol {วัน: ชื่อ}, where(emp, day), due, left}
     */
    function cal(o) {
      var seen = {}, people = o.T.list.filter(function (x) { return x.n || x.active; });
      var h = '';
      for (var i = 0; i < col(o.cyc.start); i++) h += '<span></span>';
      F.cycleDays(o.cyc).forEach(function (d) {
        var rs = o.recs.filter(function (r) { return r.day === d && (!o.emp || r.emp === o.emp); }), cls = '', a = '', b = '', tip = F.dayText(d), w;
        if (rs.length) {
          var t = rs.map(F.tone), one = rs[0];
          cls = ['wait', 'late', 'boss', 'go', 'nc'].filter(function (x) { return t.indexOf(x) >= 0; })[0];
          a = o.emp ? F.hmShort(one.arr_at) : rs.length > 1 ? rs.length + ' คน' : C.nick(one.emp);
          b = o.emp || rs.length > 1 ? '' : F.hmShort(one.arr_at);
          tip += ' · ' + rs.map(function (r) { return C.nick(r.emp) + ' ' + r.arr_at + (r.ret_at ? '–' + r.ret_at : '') + ' ' + F.toneText(r); }).join(' · ');
        } else if (o.hol[d]) { cls = 'hol'; tip += ' · ' + o.hol[d]; }
        else if (o.emp && (w = o.where(o.emp, d))) {
          if (w.state === 'leave') { a = 'ลา'; tip += ' · ' + w.label; }
          else if (w.state === 'other') { cls = 'eve'; tip += ' · ' + w.label; }
        }
        if (cls) seen[cls] = 1;
        var can = C.isBoss() && (rs.length || d <= o.today);
        cls = 'fp-d' + (cls ? ' ' + cls : '') + (d > o.today && !rs.length ? ' fut' : '') + (d === o.today ? ' today' : '') + (col(d) > 4 ? ' we' : '');
        h += (can ? '<button type="button" data-cal="' + d + '"' : '<span') + ' class="' + cls + '" title="' + esc(tip) + '"' + (can ? ' aria-label="' + esc(tip) + (rs.length ? '' : ' เพิ่มแทน') + '"' : '') + '><b>' + (+d.slice(8)) + '</b>' +
          (a ? '<small>' + esc(a) + '</small>' : '') + (b ? '<small>' + esc(b) + '</small>' : '') + (can ? '</button>' : '</span>');
      });
      var n = o.emp ? o.T.by[o.emp] || 0 : o.T.total;
      return '<div class="fp-card"><div class="fp-h fp-cy"><button type="button" class="ib" data-cy="-1" aria-label="รอบก่อน"' + (o.cyc.start <= o.first.start ? ' disabled' : '') + '>‹</button><b>' + esc(o.cyc.label) + '</b>' +
        '<button type="button" class="ib" data-cy="1" aria-label="รอบถัดไป"' + (o.cyc.id === o.cur.id ? ' disabled' : '') + '>›</button><span class="sp"></span>' +
        (o.cyc.id !== o.cur.id ? '<button type="button" class="btn sm" data-cy="0">รอบนี้</button>' : '') + '<span class="fp-n">' + (o.cyc.id === o.cur.id ? 'ไปแล้ว ' : '') + '<b>' + n + '</b> วัน</span></div>' +
        (people.length > 1 ? '<div class="chips mm-chips"><button type="button" class="chip' + (o.emp ? '' : ' on') + '" data-ce="">ทุกคน</button>' + people.map(function (x) {
          return '<button type="button" class="chip' + (o.emp === x.emp ? ' on' : '') + '" data-ce="' + esc(x.emp) + '">' + esc(C.nick(x.emp)) + '<b>' + x.n + '</b></button>';
        }).join('') + '</div>' : '') +
        '<div class="fp-cal"><i>จ</i><i>อ</i><i>พ</i><i>พฤ</i><i>ศ</i><i class="we">ส</i><i class="we">อา</i>' + h + '</div>' +
        '<div class="lg">' + LG.filter(function (x) { return seen[x[0]]; }).map(function (x) { return '<span><i class="' + x[0] + '"></i>' + x[1] + '</span>'; }).join('') + (o.T.nc && !o.emp ? '<span>ไม่นับ ' + o.T.nc + ' วัน</span>' : '') + '</div>' +
        '<div class="fp-due">ส่ง HR ' + esc(F.dayText(o.due.day)) + ' ก่อน ' + esc(o.due.time) + ' น. · <b>' + esc((o.left.late ? '' : 'อีก ') + o.left.text) + '</b></div></div>';
    }
    /** แตะวันที่มีหลายคนไป */
    function day(recs) {
      return '<div class="mm-list">' + recs.map(function (r) {
        return '<div class="mm-it"><button type="button" class="mm-tap" data-ed="' + key(r) + '">' + nm(esc(C.nick(r.emp)), esc(tm(r))) + tagOf(r) + GO + '</button></div>';
      }).join('') + '</div>';
    }

    function list(recs) {
      return '<div class="mm-list">' + recs.map(function (r) {
        var why = [C.flagText(r)].concat(whys(r)).filter(Boolean).map(esc).join(' · '), boss = C.isBoss(), el = boss ? 'button' : 'div';
        return '<div class="mm-it' + (r.counted === false ? ' off' : '') + '"><' + el + (boss ? ' type="button" data-ed="' + key(r) + '"' : '') + ' class="mm-tap">' +
          nm(esc(F.dayText(r.day)) + ' · ' + esc(C.nick(r.emp)) + (r.sub ? ' <i>แทน' + esc(C.nick(r.sub)) + '</i>' : ''), esc(tm(r)) + (why ? ' · ' + why : '')) +
          '<span class="mm-qt">' + tagOf(r) + (r.spot ? '<span class="tag ' + (r.spot === 'ok' ? 'ok">ตรงสลิป' : 'bad">ไม่ตรงสลิป') + '</span>' : '') + '</span>' + (boss ? GO : '') + '</' + el + '></div>';
      }).join('') + '</div>';
    }

    /** list = tally().list · who(emp) → คนในรายชื่อ · money(n) → ข้อความเงิน ('' = ไม่ได้ตั้งค่าเดินทาง) */
    function docs(rows, who, money) {
      var on = rows.filter(function (x) { return x.n; }), tot = rows.reduce(function (s, x) { return s + x.n; }, 0);
      function qt(n) { return '<span class="mm-qt"><span><b>' + n + '</b> วัน</span>' + (n && money(n) ? '<span>' + esc(money(n)) + ' ฿</span>' : '') + '</span>'; }
      return '<div class="mm-list">' + (rows.map(function (x) {
        var p = who(x.emp) || {};
        return '<div class="mm-it' + (x.n ? '' : ' off') + '"><button type="button" class="mm-tap" data-dv="' + esc(x.emp) + '">' +
          nm(esc(p.fname || x.emp), [esc(C.nick(x.emp)), F.KIND[x.kind] || '', p.code ? 'รหัส ' + esc(p.code) : ''].filter(Boolean).join(' · ') + (p.fname ? '' : ' · <em class="warn">ยังไม่ใส่ชื่อเต็ม</em>')) + qt(x.n) + '</button>' +
          (x.n ? '<button type="button" class="btn ic" data-dp="' + esc(x.emp) + '" aria-label="พิมพ์ของ ' + esc(C.nick(x.emp)) + '">🖨</button>' : '') + '</div>';
      }).join('') || '<div class="mm-it"><span class="muted">ยังไม่มีรายชื่อ</span></div>') +
        '<div class="mm-it fp-sum"><div class="mm-tap">' + nm('รวม ' + on.length + ' คน') + qt(tot) + '</div><button type="button" class="btn pri" data-dp="*">🖨 ทุกคน</button></div></div>';
    }

    /** rows = [{d วันที่ทำ, tm, by, what, on (วัน · ใคร), old, new, why}] ใหม่ก่อน */
    function logs(rows) {
      var dd = '', h = '';
      rows.forEach(function (l) {
        if (l.d !== dd) { h += (dd ? '</div>' : '') + '<div class="mm-day">' + esc(F.dayText(l.d)) + '</div><div class="mm-list">'; dd = l.d; }
        h += '<div class="mm-it">' + nm(esc(l.what) + (l.on ? ' <i>· ' + esc(l.on) + '</i>' : ''),
          (l.old ? '<s>' + esc(l.old) + '</s> → ' : '') + esc(l.new) + (l.why ? (l.old || l.new ? ' · ' : '') + esc(l.why) : '')) + '<span class="mm-qt"><span>' + esc(l.tm) + '</span><span>' + esc(l.by) + '</span></span></div>';
      });
      return h + (dd ? '</div>' : '');
    }

    return { today: today, waits: waits, cal: cal, day: day, list: list, docs: docs, logs: logs };
  }

  G.FuelPhone = make;
})(typeof window !== 'undefined' ? window : globalThis);
