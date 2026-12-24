/**
 * @file skill-phone.js — พาสปอร์ตทักษะบนมือถือ (จอ ≤ 600px) · จอใหญ่ใช้ตารางใน index.html เหมือนเดิม
 *
 *   people  1 คน = 1 แถว "ทำเองได้ 3 จาก 8 งาน" แตะ = แผ่นของคนนั้น · เลือกดูทีละงานได้ (ใครทำเป็นขึ้นก่อน + ปุ่มทดสอบในแถว)
 *   few     งานที่คนทำเป็นไม่ถึง 2 คน (แทนแถวล่างของตาราง) แตะ = ดูงานนั้น
 *   skills  ในแผ่นของคน: ทุกงาน + ขีดระดับ 4 ขีด + ปุ่มทดสอบ / ตั้งระดับ
 *   log     สมุดแต้ม แบ่งตามวัน · ปุ่ม ↶ = ยกเลิกรายการ
 *   redeem  ใครใช้ได้กี่แต้ม แลกอะไรได้ + ปุ่มแลก · month แต้มลงข้อมูลรายคน
 *   week    7 วันข้างหน้า: บอกเฉพาะงานที่ไม่มีคน / มีคนเดียว
 * ฟังก์ชันคืน HTML อย่างเดียว ไม่แตะหน้าจอ — ปุ่มใช้ data-* ชุดเดียวกับตารางบนคอม (ตัวฟังคลิกตัวเดียวกัน)
 *
 *   var PH = SkillPhone({ esc, art, isHead, short, day })   · tests: src/data/team-skill-phone.test.js
 */
(function (G) {
  'use strict';
  var K = G.TeamSkill;
  var GO = '<svg class="mm-go" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
  /** ชื่อระดับแบบสั้น (ช่องแคบ) */
  var LV = ['ยังไม่เคย', 'ดูงาน', 'มีคนดู', 'ทำเองได้', 'สอนได้'];

  /** ทำเองได้ (ระดับ 3 ขึ้นไป) กี่งาน จากงานที่ใช้อยู่ */
  function goodOf(r, skills) { return skills.filter(function (s) { return r.lv[s.id] >= K.GOOD; }).length; }
  /** งานที่คนทำเป็นไม่ถึง 2 คน น้อยก่อน · ยังไม่มีใครทำเป็นสักงาน (เพิ่งเริ่มใช้) = ไม่ต้องบอก */
  function fewOf(rows, skills) {
    var l = skills.map(function (s) { return { s: s, n: rows.filter(function (r) { return r.lv[s.id] >= K.GOOD; }).length }; });
    if (!rows.length || !l.some(function (x) { return x.n; })) return [];
    return l.filter(function (x) { return x.n < 2; }).sort(function (a, b) { return a.n - b.n; });
  }

  function make(C) {
    var esc = C.esc;
    function nm(name, sub) { return '<span class="mm-nm"><b>' + name + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</span>'; }
    /** ขีดระดับ 4 ขีด */
    function bar(v) { return '<span class="lvb l' + v + '" aria-hidden="true">' + [1, 2, 3, 4].map(function (i) { return '<i' + (i <= v ? ' class="on"' : '') + '></i>'; }).join('') + '</span>'; }
    /** ปุ่มขวาของงานหนึ่ง: ทดสอบ · ครบแล้ว · ตั้งระดับ (โหมดตั้งต้น) — ไม่ใช่หัวหน้า = ไม่มีปุ่ม */
    function act(r, s, base) {
      if (!C.isHead()) return '';
      var d = ' data-p="' + esc(r.name) + '" data-s="' + esc(s.id) + '" aria-label="';
      if (base) return '<button type="button" class="btn"' + d + 'ตั้งระดับ ' + esc(r.short + ' ' + s.name) + '">ตั้งระดับ</button>';
      return r.lv[s.id] >= K.MAX ? '<span class="sk-full">ครบ</span>' : '<button type="button" class="btn"' + d + 'ทดสอบ ' + esc(r.short + ' ' + s.name) + '">ทดสอบ</button>';
    }

    /* ── ทักษะ: รายชื่อ ── */
    /** o = {skills, pick: งานที่เลือกดู (null = ทุกงาน)} */
    function people(rows, o) {
      if (!rows.length) return '<div class="mm-list"><div class="mm-it"><span class="muted">ไม่มีคนในกะนี้</span></div></div>';
      var s = o.pick, list = !s ? rows : rows.slice().sort(function (a, b) { return b.lv[s.id] - a.lv[s.id]; });
      return '<div class="mm-list">' + list.map(function (r) {
        var who = '<button type="button" class="mm-tap" data-who="' + esc(r.name) + '">';
        if (s) return '<div class="mm-it">' + who + '<span class="mm-nm"><b>' + esc(r.short) + '</b>' + bar(r.lv[s.id]) + '</span><span class="lvt">' + LV[r.lv[s.id]] + '</span></button>' + act(r, s, false) + '</div>';
        return '<div class="mm-it">' + who + nm(esc(r.short), 'ทำเองได้ ' + goodOf(r, o.skills) + ' จาก ' + o.skills.length + ' งาน' + (r.shift ? ' · ' + esc(r.shift) : '')) +
          '<span class="mm-qt"><span><b>' + r.pts + '</b> แต้ม</span></span>' + GO + '</button></div>';
      }).join('') + '</div>';
    }
    function few(rows, skills) {
      var l = fewOf(rows, skills);
      return l.length ? '<div class="chips mm-chips sk-few"><span class="muted">คนทำเป็นน้อย</span>' + l.map(function (x) {
        return '<button type="button" class="chip ' + (x.n ? 'c1' : 'c0') + '" data-few="' + esc(x.s.id) + '">' + esc(x.s.name) + '<b>' + (x.n ? x.n + ' คน' : 'ไม่มี') + '</b></button>';
      }).join('') + '</div>' : '';
    }

    /* ── แผ่นของคนหนึ่ง: ทุกงาน ── */
    function skills(r, list, base) {
      return '<div class="mm-list sk-list">' + list.map(function (s) {
        var v = r.lv[s.id];
        return '<div class="mm-it">' + C.art(s.id) + '<span class="mm-nm"><b>' + esc(s.name) + '</b>' + bar(v) + '</span><span class="lvt" title="' + esc(K.LEVELS[v]) + '">' + LV[v] + '</span>' + act(r, s, base) + '</div>';
      }).join('') + '</div>';
    }

    /* ── สมุดแต้ม ── */
    /** list = [{d วันที่, who, text, sub, pts (HTML), gone, act (HTML)}] ใหม่ก่อน · โชว์ทีละ max แถว */
    function log(list, max) {
      var day = '', h = '';
      list.slice(0, max).forEach(function (e) {
        if (e.d !== day) { h += (day ? '</div>' : '') + '<div class="mm-day">' + esc(C.day(e.d)) + '</div><div class="mm-list">'; day = e.d; }
        h += '<div class="mm-it' + (e.gone ? ' gone' : '') + '"><div class="mm-tap">' + nm(esc(e.who), '<span class="what">' + esc(e.text) + '</span>' + (e.sub ? ' · ' + esc(e.sub) : '')) +
          '<span class="mm-qt">' + e.pts + '</span></div>' + (e.act || '') + '</div>';
      });
      return h + '</div>' + (list.length > max ? '<button type="button" class="btn mm-more" data-more>ดูเพิ่ม (เหลืออีก ' + (list.length - max) + ' รายการ)</button>' : '');
    }

    /* ── แลกของ ── */
    function redeem(rows, list) {
      return '<div class="mm-list">' + rows.map(function (r) {
        var can = list.filter(function (x) { return r.use >= x.cost; }), nx = K.nextReward({ rewards: list }, r.use);
        var sub = can.length ? '<em class="ok">แลกได้</em> ' + can.map(function (x) { return esc(x.name); }).join(' · ') : nx ? 'อีก ' + (nx.cost - r.use) + ' แต้ม แลก' + esc(nx.name) + 'ได้' : 'ยังไม่มีของรางวัล';
        return '<div class="mm-it"><button type="button" class="mm-tap" data-who="' + esc(r.name) + '">' + nm(esc(r.short), sub + (r.hold ? ' · จอง ' + r.hold : '')) +
          '<span class="mm-qt"><span><b>' + r.use + '</b> แต้ม</span></span></button>' +
          (can.length && C.isHead() ? '<button type="button" class="btn" data-rg="' + esc(r.name) + '" aria-label="แลกของให้ ' + esc(r.short) + '">แลก</button>' : '') + '</div>';
      }).join('') + '</div>';
    }
    /** แต้มลงข้อมูลรายคน: คนที่ยังไม่มีแต้มรวมเป็นบรรทัดเดียว · rows = [{short, x: {close…}}] · cols = [[ช่อง, ชื่อ]] */
    function month(rows, cols, cap) {
      var some = rows.filter(function (r) { return r.x.pts || r.x.late; }), none = rows.filter(function (r) { return some.indexOf(r) < 0; });
      return (some.length ? '<div class="mm-list">' + some.map(function (r) {
        return '<div class="mm-it"><div class="mm-tap">' + nm(esc(r.short), cols.filter(function (c) { return r.x[c[0]]; }).map(function (c) { return c[1] + ' ' + r.x[c[0]]; }).join(' · ')) +
          '<span class="mm-qt"><span><b>' + r.x.pts + '</b>' + (cap ? ' / ' + cap : '') + '</span>' + (cap && r.x.pts >= cap ? '<small>เต็ม</small>' : '') + '</span></div></div>';
      }).join('') + '</div>' : '') + (none.length ? '<p class="note">ยังไม่มีแต้มเดือนนี้: ' + none.map(function (r) { return esc(r.short); }).join(' · ') + '</p>' : '');
    }

    /* ── 7 วันข้างหน้า ── */
    /** cov = TeamSkill.coverage · info(c) → {hol, leave} */
    function week(cov, list, info) {
      var day = '', h = '';
      cov.forEach(function (c) {
        var x = info(c), no = [], one = [];
        if (c.date !== day) { h += (day ? '</div>' : '') + '<div class="mm-day">' + esc(C.day(c.date)) + (x.hol ? ' · ' + esc(x.hol) : '') + '</div><div class="mm-list">'; day = c.date; }
        list.forEach(function (s) { if (!c.staff) return; if (!c.n[s.id]) no.push(esc(s.name)); else if (c.n[s.id] === 1) one.push(esc(s.name) + ' (' + esc(C.short(c.who[s.id][0])) + ')'); });
        h += '<div class="mm-it">' + nm(esc(c.name) + ' <i>' + (c.staff ? 'มา ' + c.staff + ' คน' : 'ไม่มีคนเข้ากะ') + (x.leave ? ' · ลา ' + esc(x.leave) : '') + '</i>',
          (no.length ? '<em class="bad">ไม่มีคนทำเป็น</em> ' + no.join(' · ') : '') + (no.length && one.length ? '<br>' : '') + (one.length ? '<em class="warn">มีคนเดียว</em> ' + one.join(' · ') : '') +
          (c.staff && !no.length && !one.length ? '<em class="ok">✓ ครบทุกงาน</em>' : '')) + '</div>';
      });
      return h + '</div>';
    }

    return { people: people, few: few, skills: skills, log: log, redeem: redeem, month: month, week: week };
  }

  G.SkillPhone = make;
  make.goodOf = goodOf; make.fewOf = fewOf; make.LV = LV;
})(typeof window !== 'undefined' ? window : globalThis);
