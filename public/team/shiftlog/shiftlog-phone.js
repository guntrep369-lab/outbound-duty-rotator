/**
 * @file shiftlog-phone.js — สมุดกะบนมือถือ (จอ ≤ 600px): แท็บส่งผิดเป็นแถว · จอใหญ่ใช้ตารางเดิม
 *
 *   top    ส่งถูก · ถึงลูกค้า · จับได้ก่อน ในแถวเดียว + ที่มาของตัวเลขบรรทัดเล็ก
 *   ask    กะที่ยังไม่ตอบว่าจับหยิบผิดได้ไหม — ตอบ มี / ไม่มี จากตรงนี้ ทีละกะ
 *   list   1 เรื่อง = 1 แถว ล่าสุดก่อน แตะ = เปิดแก้
 *   trend  ย้อนหลังเดือนละแถว
 * ฟังก์ชันคืน HTML อย่างเดียว ไม่แตะหน้าจอ
 *
 *   var PH = ShiftPhone({ esc, js })   js = ค่าใน onclick="…" · tests: src/data/shiftlog-phone.test.js
 */
(function (G) {
  'use strict';
  var GO = '<svg class="mm-go" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
  var ASK = 2;   // กะที่ยังไม่ตอบ ขึ้นก่อนกี่กะ ที่เหลือพับไว้

  function make(C) {
    var esc = C.esc, js = C.js;

    /* t = {acc, star, medal(HTML), good, escaped, caught, notes:[ข้อความ]} */
    function top(t) {
      function box(cls, l, v) { return '<div class="ep-t' + (cls ? ' ' + cls : '') + '"><span>' + l + '</span><b>' + v + '</b></div>'; }
      return '<div class="ep-ts">' +
        box(t.good ? 'ok' : '', 'ส่งถูก', esc(t.acc) + (t.star ? '<sup title="ข้อมูลยังไม่ครบ">*</sup>' : '') + (t.medal || '')) +
        box(t.escaped ? 'bad' : '', 'ถึงลูกค้า', t.escaped) + box('', 'จับได้ก่อน', t.caught) + '</div>' +
        '<p class="ep-n">' + t.notes.map(esc).join(' · ') + '</p>';
    }

    /* rows = [{date, shift, day, name}] เก่าก่อน */
    function ask(rows) {
      if (!rows.length) return '';
      function one(u) {
        var k = js(u.date) + ',' + js(u.shift);
        return '<div class="mm-it wait"><span class="mm-nm"><b>' + esc(u.day) + ' · ' + esc(u.name) + '</b><small>จับหยิบผิด / แพ็คผิดได้ไหม</small></span>' +
          '<button type="button" class="ep-y" onclick="errNew(' + k + ',{found:\'before\'})">มี</button>' +
          '<button type="button" class="ep-no" onclick="errNone(' + k + ')">ไม่มี</button></div>';
      }
      var a = rows.slice(0, ASK), b = rows.slice(ASK);
      return '<div class="mm-list">' + a.map(one).join('') + '</div>' +
        (b.length ? '<details class="mm-rest"><summary>ยังไม่ตอบอีก ' + b.length + ' กะ</summary><div class="mm-list">' + b.map(one).join('') + '</div></details>' : '');
    }

    /* list = [[รหัส, ชื่อ, จำนวน]] */
    function chips(list, cur) {
      return list.map(function (c) {
        return '<button type="button" class="dn-chip' + (cur === c[0] ? ' on' : '') + '" aria-pressed="' + (cur === c[0]) + '" onclick="erPick(' + js(c[0]) + ')">' + esc(c[1]) + ' ' + c[2] + '</button>';
      }).join('');
    }

    /* rows = [{id, dow, d, type, order, n, sub:[…], text, found, foundT, linked}] */
    function list(rows) {
      return '<div class="mm-list">' + rows.map(function (e) {
        return '<div class="mm-it"><button type="button" class="mm-tap" onclick="errEdit(' + js(e.id) + ')">' +
          '<span class="ep-d"><b>' + esc(e.d) + '</b>' + esc(e.dow) + '</span>' +
          '<span class="mm-nm"><b>' + esc(e.type) + '</b>' +
          '<small>' + (e.order ? '<em>' + esc(e.order) + '</em>' + (e.linked ? ' 🔗' : '') + ' · ' : '') + e.sub.concat(e.n > 1 ? [e.n + ' ออเดอร์'] : []).map(esc).join(' · ') + '</small>' + (e.text ? '<small class="ep-x">' + esc(e.text) + '</small>' : '') + '</span>' +
          '<span class="fchip ' + esc(e.found) + '">' + esc(e.foundT) + '</span>' + GO + '</button></div>';
      }).join('') + '</div>';
    }

    /* rows = [{name, star, wait, acc, orders, escaped, oneIn, caught, rate, answered, slots}] ล่าสุดก่อน */
    function trend(rows) {
      return '<div class="mm-list">' + rows.map(function (x) {
        var none = !x.orders && !x.escaped && !x.caught;
        return '<div class="mm-it"><span class="mm-nm"><b>' + esc(x.name) + (x.star ? '<sup class="er-star">*</sup>' : '') + (x.wait ? ' ⏳' : '') + '</b><small>' + (none ? 'ยังไม่มีข้อมูล' :
          'ออเดอร์ ' + esc(x.orders) + ' · <em class="' + (x.escaped ? 'bad' : 'ok') + '">ถึงลูกค้า ' + x.escaped + '</em>' + (x.oneIn ? ' (1 ใน ' + esc(x.oneIn) + ')' : '') +
          ' · จับได้ก่อน ' + x.caught + (x.rate === null ? '' : ' (' + x.rate + '%)') + (x.slots ? ' · ตอบ ' + x.answered + '/' + x.slots + ' กะ' : '')) + '</small></span>' +
          '<span class="mm-qt"><b>' + esc(x.acc) + '</b></span></div>';
      }).join('') + '</div>';
    }
    return { top: top, ask: ask, chips: chips, list: list, trend: trend };
  }
  G.ShiftPhone = make;
})(typeof window !== 'undefined' ? window : globalThis);
