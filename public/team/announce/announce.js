/**
 * @file announce.js — ประกาศทีม: ตัวคิด + HTML ที่ใช้ร่วมกันสองหน้า
 *   announce/index.html  หัวหน้าเขียน / ดูว่าใครอ่านแล้ว / เตือนซ้ำ / ถอน
 *   team/index.html      การ์ดบนสุดของหน้าวันนี้ น้อง / หัวหน้ากะ กดรับทราบทีเดียวจบ
 *
 * window.TeamAnn
 *   MAX 300 ตัว · DAYS แสดงถึง วันนี้ / พรุ่งนี้ / 7 วัน (นับวันนี้ด้วย) · GAP เตือนซ้ำห่างกัน 30 นาที · TIMES ไม่เกิน 5 ครั้ง
 *   bkk(ms) → 'YYYY-MM-DD' วันไทย · untilOf(ms, days) → วันสุดท้ายที่ยังแสดง
 *   clean(p) → {id, body, aud, aud_name, emps, days, pic} | throw ข้อความไทย    กฎเดียวกับ team_ann_send ใน supabase/team.sql
 *   shifts(R, day) → [{id, name}]                 กะของวันนั้นจากตารางกะ (ชื่อจริงที่ตั้งไว้)
 *   spans(R, day, days, shift) → [{from, to, names}]
 *     คนของกะนั้นในช่วงที่แสดง — ปกติชุดเดียว · คาบสลับกะ / คนย้ายกลุ่มกลางช่วง = หลายชุด หัวหน้าต้องเลือกว่าหมายถึงชุดไหน (ไม่เดาให้)
 *     นับคนที่หยุด / ลาวันนั้นด้วย (ต้องรู้เรื่องเหมือนกัน) · ไม่นับ OS (ไม่มีบัญชี)
 *   targets(members, emps, R) → {to: [ชื่อ], none: [ชื่อเล่น]}   emps = null คือทุกคน · none = อยู่ในตารางกะแต่ยังไม่มีบัญชี ต้องบอกเอง
 *   tally(a) → {n, read, left: [คนที่ยังไม่อ่าน], can: เตือนได้กี่คน, tell: [ต้องบอกเอง]}
 *   homeHtml(list, o) การ์ดในหน้าวันนี้ · whoHtml(a) ใครอ่านแล้ว
 *   HEADS รูปหัวสำเร็จ 12 แบบ (art/an-<id>.webp) — แนบเป็นไฟล์ชื่อ hd<id>.jpg ฐานข้อมูลเห็นเป็นรูปแนบธรรมดา
 *     headOf(pic) → id | '' · headHtml(pic, base) รูปหัวจากไฟล์ของเว็บ (ไม่ต้องขอลิงก์) ใช้บนสุดของการ์ด
 *
 * ต้องโหลด roster-people.js + roster-calc.js + wms-shifts.js ก่อน (เฉพาะ shifts / spans) · โหลดเป็น classic script
 */
(function (G) {
  'use strict';

  var MAX = 300, GAP = 30 * 60000, TIMES = 5;
  var DAYS = [{ n: 1, label: 'วันนี้' }, { n: 2, label: 'พรุ่งนี้' }, { n: 7, label: '7 วัน' }];
  var MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  var DOW = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  var PIC_RE = /^[a-z0-9]{6,16}\.jpg$/;
  var HEADS = [
    { id: 'promo', name: 'วันโปร' }, { id: 'urgent', name: 'ด่วน' }, { id: 'meeting', name: 'ประชุม' }, { id: 'shift', name: 'เปลี่ยนกะ' },
    { id: 'holiday', name: 'วันหยุด' }, { id: 'wrong', name: 'ระวังส่งผิด' }, { id: 'safety', name: 'ความปลอดภัย' }, { id: 'train', name: 'สอนงาน' },
    { id: 'count', name: 'นับสต๊อก' }, { id: 'clean', name: 'ทำความสะอาด' }, { id: 'party', name: 'เลี้ยงทีม' }, { id: 'system', name: 'ระบบ / แอป' },
  ];

  function fail(m) { var e = new Error(m); e.team = true; return e; }
  function len(s) { return Array.from(s).length; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* ── วัน (เวลาไทยเสมอ แบบเดียวกับ team_private.bkk) ── */
  function bkk(ms) { return new Date(ms + 7 * 3600000).toISOString().slice(0, 10); }
  function addD(s, n) { return new Date(Date.parse(s + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10); }
  function untilOf(ms, days) { return addD(bkk(ms), days - 1); }
  function dayText(s) { var p = String(s).split('-'); return DOW[new Date(s + 'T00:00:00Z').getUTCDay()] + ' ' + (+p[2]) + ' ' + MON[+p[1] - 1]; }
  /** "วันนี้" / "พรุ่งนี้" / "พ. 30 ธ.ค." */
  function untilText(until, today) { return until === today ? 'วันนี้' : until === addD(today, 1) ? 'พรุ่งนี้' : dayText(until); }
  /** "แสดงถึงพรุ่งนี้" / "แสดงถึง พ. 30 ธ.ค." */
  function tilText(until, today) { var t = untilText(until, today); return 'แสดงถึง' + (/^[วพ][ัร]/.test(t) ? '' : ' ') + t; }
  /** "24 ธ.ค. 14:05" */
  function whenText(at) {
    var ms = Date.parse(at), d = new Date(ms + 7 * 3600000).toISOString();
    return isFinite(ms) ? +d.slice(8, 10) + ' ' + MON[+d.slice(5, 7) - 1] + ' ' + d.slice(11, 16) : '';
  }
  function audText(a) { return a.aud === 'all' ? 'ทุกคน' : a.aud_name || 'กะเดียว'; }

  /* ── กฎตอนส่ง (ตรงกับ team_ann_send) ── */
  function cleanBody(s) { return String(s == null ? '' : s).replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').replace(/^[ \n\t]+|[ \n\t]+$/g, ''); }
  function clean(p) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) throw fail('ข้อมูลไม่ครบ');
    if (!UUID_RE.test(String(p.id || ''))) throw fail('รหัสประกาศไม่ถูกต้อง');
    var body = cleanBody(p.body);
    if (!body) throw fail('พิมพ์ข้อความก่อน');
    if (len(body) > MAX) throw fail('ข้อความยาวเกิน ' + MAX + ' ตัว');
    if (['all', 'morning', 'evening'].indexOf(p.aud) < 0) throw fail('เลือกว่าส่งถึงใคร');
    if (['1', '2', '7'].indexOf(String(p.days == null ? '' : p.days)) < 0) throw fail('เลือกว่าแสดงถึงวันไหน');
    var pic = p.pic == null ? '' : String(p.pic);
    if (pic && !PIC_RE.test(pic)) throw fail('ชื่อไฟล์รูปไม่ถูกต้อง');
    return { id: p.id, body: body, aud: p.aud, aud_name: p.aud === 'all' ? '' : Array.from(String(p.aud_name || '').trim()).slice(0, 40).join(''),
      emps: p.aud === 'all' ? null : (Array.isArray(p.emps) ? p.emps : []).filter(function (x) { return typeof x === 'string' && x; }), days: +p.days, pic: pic };
  }

  /* ── ส่งถึงใคร ── */
  function shifts(R, day) {
    var WS = G.WmsShifts, def = WS.at(R && R.shiftDefs, day);
    return def.order.map(function (id) { return { id: id, name: def.shifts[id].name }; });
  }
  function spans(R, day, days, shift) {
    var RC = G.RosterCalc, out = [];
    if (!R || !RC) return out;
    for (var i = 0; i < days; i++) {
      var d = addD(day, i), ppl = RC.shiftPeople(R, d, shift);
      if (!ppl) continue;                                  // วันนั้นยังไม่มีคาบในตารางกะ
      var names = ppl.filter(function (x) { return !x.os; }).map(function (x) { return x.name; }), key = names.slice().sort().join('\n');
      var last = out[out.length - 1];
      if (last && last.key === key) last.to = d;
      else out.push({ from: d, to: d, names: names, key: key });
    }
    return out.map(function (x) { return { from: x.from, to: x.to, names: x.names }; });
  }
  function reader(m) { return !!(m && m.active && (m.role === 'lead' || m.role === 'staff') && m.emp); }
  function targets(members, emps, R) {
    var ms = (members || []).filter(function (m) { return m && m.active && m.emp; }), has = {};
    ms.forEach(function (m) { if (reader(m) || m.role === 'head') has[m.emp] = 1; });   // บัญชีดูอย่างเดียวไม่ได้รับประกาศ — ต้องบอกเอง
    var ppl = (R && Array.isArray(R.employees) ? R.employees : []).filter(function (x) { return x && typeof x.name === 'string'; });
    return {
      to: ms.filter(function (m) { return reader(m) && (!emps || emps.indexOf(m.emp) >= 0); }).map(function (m) { return m.name || m.emp; }),
      none: ppl.filter(function (x) { return !has[x.name] && (!emps || emps.indexOf(x.name) >= 0); }).map(function (x) { return x.nick || x.name; }),
    };
  }

  /* ── ใครอ่านแล้ว ── */
  function tally(a) {
    var to = (a && a.to) || [], left = to.filter(function (x) { return !x.read_at; });
    return { n: to.length, read: to.length - left.length, left: left,
      can: left.filter(function (x) { return x.push; }).length, tell: left.filter(function (x) { return !x.push; }) };
  }
  /** ผลหลังกดเตือนซ้ำ · push = เด้งกี่คน · tell = ไม่ได้เปิดรับเตือนกี่คน */
  function remindText(push, tell) {
    if (!push && !tell) return 'อ่านครบทุกคนแล้ว';
    return (push ? 'เตือนซ้ำแล้ว ' + push + ' คน' : '') + (push && tell ? ' · ' : '') + (tell ? 'อีก ' + tell + ' คนไม่ได้เปิดรับเตือน ต้องบอกเอง' : '');
  }

  /* ── HTML ── */
  function svg(p, n) { return '<svg width="' + n + '" height="' + n + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>'; }
  var IC = {
    horn: '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    off: '<path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M17 17H4a1 1 0 0 1-.74-1.673C4.59 13.956 6 12.499 6 8a6 6 0 0 1 .258-1.742"/><path d="m2 2 20 20"/><path d="M8.668 3.01A6 6 0 0 1 18 8c0 2.687.77 4.653 1.707 6.05"/>',
  };
  function icon(k, n) { return svg(IC[k], n || 16); }

  /** รายชื่อ: ยังไม่อ่านก่อน (🔕 = ยังไม่เปิดรับเตือน) แล้วคนที่อ่านแล้ว */
  function whoHtml(a) {
    return '<ul class="an-who">' + a.to.slice().sort(function (x, y) { return (x.read_at ? 1 : 0) - (y.read_at ? 1 : 0); }).map(function (x) {
      return x.read_at ? '<li class="an-p ok" title="อ่าน ' + esc(whenText(x.read_at)) + '">' + icon('check', 14) + esc(x.name) + '<span class="an-sr"> อ่านแล้ว</span></li>'
        : '<li class="an-p">' + esc(x.name) + ' ยังไม่อ่าน' + (x.push ? '' : '<i class="an-off">' + icon('off', 14) + '</i><span class="an-sr"> ไม่ได้เปิดรับเตือน</span>') + '</li>';
    }).join('') + '</ul>';
  }
  function barHtml(t) {
    return '<div class="an-bar" aria-hidden="true"><i style="width:' + (t.n ? Math.round(t.read / t.n * 100) : 0) + '%"></i></div>';
  }

  /** hd<id>.jpg → id · รูปที่แนบเองชื่อเป็นเลขฐานสิบหก ไม่มีตัว h ไม่ชนกัน */
  function headOf(pic) {
    var m = /^hd([a-z]+)\.jpg$/.exec(pic || '');
    return m && HEADS.some(function (h) { return h.id === m[1]; }) ? m[1] : '';
  }
  function headHtml(pic, base) {
    var id = headOf(pic);
    return id ? '<div class="an-top"><img src="' + esc(base || '') + 'art/an-' + id + '.webp" alt="" width="1120" height="480" decoding="async" onerror="this.parentNode.remove()"></div>' : '';
  }
  function picHtml(a) { return a.pic && !headOf(a.pic) ? '<a class="an-pic" data-an-pic="' + esc(a.id) + '" target="_blank" rel="noopener" aria-label="ดูรูปเต็ม"><img alt="รูปที่แนบมากับประกาศ"></a>' : ''; }
  /** การ์ดของน้อง 1 ประกาศ — ยังไม่อ่าน = การ์ดเต็ม + ปุ่มรับทราบ · อ่านแล้ว = บรรทัดเดียว แตะเปิดดูซ้ำได้ · บัญชีกลาง = อ่านได้ กดไม่ได้ */
  function cardHtml(a, o) {
    var id = esc(a.id), foot = 'ส่งถึง' + esc(audText(a)) + ' · ' + esc(tilText(a.until, o.today));
    if (a.can && a.read_at) {
      var open = !!(o.open || {})[a.id];
      return '<div class="an-one"><button type="button" class="an-line" data-an-open="' + id + '" aria-expanded="' + open + '">' + icon('horn', 18) +
        '<span>' + (open ? 'ประกาศจากหัวหน้า' : esc(a.body)) + '</span><i class="an-ch">' + icon('down', 18) + '</i></button>' +
        (open ? '<div class="an-more">' + headHtml(a.pic, o.base) + '<p class="an-body">' + esc(a.body) + '</p>' + picHtml(a) + '<small>รับทราบแล้ว ' + esc(whenText(a.read_at)) + ' · ' + esc(tilText(a.until, o.today)) + '</small></div>' : '') + '</div>';
    }
    var err = (o.err || {})[a.id];
    return '<section class="an-card" aria-label="ประกาศจากหัวหน้า">' + headHtml(a.pic, o.base) + '<div class="an-hd">' + icon('horn', 18) + 'ประกาศจากหัวหน้า</div><p class="an-body">' + esc(a.body) + '</p>' + picHtml(a) +
      (a.can ? '<button type="button" class="an-ok" data-an-ack="' + id + '">' + icon('check', 20) + 'รับทราบ</button>'
        : '<p class="an-shared">นี่คือบัญชีกลาง กดรับทราบแทนใครไม่ได้ — เข้าด้วยบัญชีของตัวเอง</p>') +
      '<p class="an-err" role="alert">' + (err ? '⚠ ' + esc(err) : '') + '</p><small>' + foot + '</small></section>';
  }
  function homeHtml(list, o) { return (list || []).map(function (a) { return cardHtml(a, o || {}); }).join(''); }

  G.TeamAnn = {
    MAX: MAX, GAP: GAP, TIMES: TIMES, DAYS: DAYS, HEADS: HEADS, headOf: headOf, headHtml: headHtml, PIC_RE: PIC_RE, UUID_RE: UUID_RE,
    bkk: bkk, addD: addD, untilOf: untilOf, dayText: dayText, untilText: untilText, tilText: tilText, whenText: whenText, audText: audText,
    clean: clean, cleanBody: cleanBody, len: len, shifts: shifts, spans: spans, reader: reader, targets: targets, tally: tally, remindText: remindText,
    icon: icon, whoHtml: whoHtml, barHtml: barHtml, cardHtml: cardHtml, homeHtml: homeHtml, esc: esc, fail: fail,
  };
})(typeof window !== 'undefined' ? window : globalThis);
