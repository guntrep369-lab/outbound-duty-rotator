/**
 * @file team-members.js — แท็บสมาชิกทีมบนมือถือ (จอ ≤ 600px): รายชื่อสั้นๆ แตะ = แผ่นแก้ของคนนั้น · จอใหญ่ใช้ตารางเดิม
 *
 *   miss   คนในตารางกะที่ยังไม่มีบัญชี + ปุ่มส่งลิงก์
 *   list   1 คน = 1 แถว · แถวแก้อะไรไม่ได้ เลื่อนจอแล้วไม่โดนช่องสิทธิ์ · บัญชีที่ปิดแล้วพับไว้
 *   form   ช่องในแผ่น (ชื่อ · เป็นใครในตารางกะ · สิทธิ์ · ใช้งาน) บันทึกเมื่อกดบันทึก
 * ฟังก์ชันคืน HTML อย่างเดียว ไม่แตะหน้าจอ · สิทธิ์จริงฐานเป็นคนตัดสิน (team_set_member) เหมือนตารางบนคอม
 *
 *   var MB = TeamMembers({ esc, roles, label })   · tests: src/data/team-members.test.js
 */
(function (G) {
  'use strict';
  var GO = '<svg class="mm-go" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';

  function make(C) {
    var esc = C.esc;

    function miss(names) {
      if (!names.length) return '';
      return '<div class="mm-list mb-miss"><div class="mm-it wait"><span class="mm-nm"><b>ยังไม่มีบัญชี ' + names.length + ' คน</b><small>' + names.map(esc).join(' · ') + '</small></span>' +
        '<button type="button" class="btn pri" data-mb="link">ส่งลิงก์</button></div></div>';
    }

    /* rows = [{uid, name, email, emp, nick, role, active, me, pend, close}] เรียงแล้ว · head = แตะแก้ได้ */
    function list(rows, head) {
      function one(m) {
        var work = m.role === 'lead' || m.role === 'staff';
        var sub = [head ? '' : esc(m.email), m.emp ? (m.nick && m.nick !== m.name ? 'ในตารางกะ ' + esc(m.nick) : '') : work ? '<em class="warn">ยังไม่ผูกชื่อในตารางกะ</em>' : head ? esc(m.email) : '',
          work && m.active ? 'ปิดกะเดือนนี้ ' + m.close + ' ครั้ง' : '', m.pend ? '<em class="warn">รอตั้งรหัสใหม่</em>' : ''].filter(Boolean).join(' · ');
        var in1 = '<span class="mm-nm"><b>' + esc(m.name) + (m.me ? ' <i>(ฉัน)</i>' : '') + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</span><span class="mb-r ' + esc(m.role) + '">' + esc(C.label[m.role] || m.role) + '</span>';
        return '<div class="mm-it' + (m.active ? '' : ' off') + '">' + (head ? '<button type="button" class="mm-tap" data-mu="' + esc(m.uid) + '">' + in1 + GO + '</button>' : '<span class="mm-tap">' + in1 + '</span>') + '</div>';
      }
      var on = rows.filter(function (m) { return m.active; }), off = rows.filter(function (m) { return !m.active; });
      return '<div class="mm-list">' + on.map(one).join('') + '</div>' +
        (off.length ? '<details class="mm-rest"><summary>ปิดใช้งานแล้ว ' + off.length + ' คน</summary><div class="mm-list">' + off.map(one).join('') + '</div></details>' : '');
    }

    /* m = แถวเดียวกับ list + when · emps = <select data-f="emp"> ที่หน้าทำมา (คนที่มีบัญชีแล้วเลือกไม่ได้) */
    function form(m, emps) {
      return (m.emp ? '' : '<label class="mb-f"><span>ชื่อ</span><input type="text" data-f="name" maxlength="60" autocomplete="off" value="' + esc(m.name) + '"></label>') +
        '<label class="mb-f"><span>เป็นใครในตารางกะ</span>' + emps + '</label>' +
        '<fieldset class="mb-f"><legend>สิทธิ์</legend><div class="mb-seg">' + C.roles.map(function (r) {
          return '<label><input type="radio" name="mb-role" value="' + r + '"' + (r === m.role ? ' checked' : '') + '><span>' + esc(C.label[r]) + '</span></label>';
        }).join('') + '</div></fieldset>' +
        '<label class="mb-on"><span>ใช้งานได้<small>ปิด = เข้าแอปทีมไม่ได้ ข้อมูลที่เคยลงยังอยู่</small></span><input type="checkbox" data-f="active"' + (m.active ? ' checked' : '') + '></label>' +
        '<p class="mb-s">' + esc(m.email) + (m.when ? '<br>แก้ล่าสุด ' + m.when : '') + '</p>';
    }
    return { miss: miss, list: list, form: form };
  }
  G.TeamMembers = make;
})(typeof window !== 'undefined' ? window : globalThis);
