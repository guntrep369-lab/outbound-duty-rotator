/**
 * @file setup-app.js — หน้าตั้งค่ารวม (หัวหน้า): วาดหมวด หา แก้ บันทึก · ช่องอยู่ใน setup-core.js ที่เก็บอยู่ใน setup-io.js
 *
 * แก้แล้วยังไม่บันทึกจนกดปุ่มในแถบล่าง แถบบอกว่าอะไรเปลี่ยนเป็นอะไร · หมวด "เครื่องนี้" กับค่าแรง มีผลทันทีเพราะอยู่ในเครื่องนี้เครื่องเดียว
 * ที่อยู่: setup/#หมวด หรือ setup/#หมวด/ช่อง — ปุ่ม ⚙ จากหน้าอื่นลิงก์มาแบบนี้ แล้วแถวนั้นสว่างขึ้น
 */
(function (G) {
  'use strict';

  var D0 = G.document, C0 = G.SetupCore, gate = G.TeamGate, $ = function (i) { return D0.getElementById(i); }, ART = '../art/', RK = 'wms:team:roster';
  var PIC = { need: 'tab-list', ship: 'ew-load', shift: 'ic-roster', fuel: 'ic-fuel', mail: 'tab-report', people: 'ic-team', alert: 'btn-bell', pts: 'tab-gift', goal: 'tab-target', link: 'btn-link', dev: 'eq-pc', back: 'btn-cloud' };
  var GROUP = { scan: 'scan', mail: 'mail', remind: 'remind', task: 'task', fuel: 'fuel', ppl: 'fuel', boss: 'fuel', skill: 'skill', kpi: 'kpi', proof: 'proof', dev: 'dev' };
  var app = $('s-app'), main = $('s-main'), wide = G.matchMedia('(min-width:1024px)');
  var db = null, io = null, D = {}, M = { F: {}, ORD: [] }, S = {}, C = {}, at = 'need', q = '', pick = 0, want = '', bad = {}, sure = '', busy = false, tm = 0, err = '', mailMsg = null, fill = null, roster = null, sync = null, loadedAt = 0, kpiOld = null, push = { sup: 'none', on: false }, backMsg = '';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pic(n) { return '<img src="' + ART + PIC[n] + '.webp" alt="" onerror="this.style.visibility=\'hidden\'">'; }
  function read() { try { var v = JSON.parse(G.localStorage.getItem(RK) || 'null'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } }
  function today() { return new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10); }
  function href(to) { var p = to.split('#'); return '../' + p[0] + gate.q() + (p[1] ? '#' + p[1] : ''); }
  function open(to, t, c) { return '<a class="btn sm' + (c ? ' ' + c : '') + '" href="' + esc(href(to)) + '">' + t + '</a>'; }
  function toast(t) { var e = $('s-toast'); e.textContent = t; e.hidden = false; clearTimeout(tm); tm = setTimeout(function () { e.hidden = true; }, 3200); }
  function dirty() { return M.ORD.filter(function (k) { return M.F[k].src !== 'dev' && C[k] !== undefined && C[k] !== S[k]; }); }

  /* ══ ข้อมูลเข้ามา ══ ช่องที่ยังไม่แก้ตามค่าใหม่ ช่องที่กำลังแก้ยังเป็นของคนแก้ */
  function take() {
    M = C0.fields(D); var R = C0.read(D);
    Object.keys(R).forEach(function (k) { if (S[k] === undefined || C[k] === S[k] || C[k] === undefined) C[k] = R[k]; S[k] = R[k]; });
    Object.keys(S).forEach(function (k) { if (R[k] === undefined) { delete S[k]; delete C[k]; } });
  }
  function changed() { take(); paint(true); note(); if (want) light(want); }
  /** จำนวนเรื่องที่ต้องดู ให้เมนูของแอปขึ้นเลขได้โดยไม่ต้องโหลดเอง */
  function note() {
    if (!whole()) return; var n = C0.needs(D, S).length;
    try { G.localStorage.setItem('wms:team:' + (gate.demo() ? 'demo:' : '') + 'setup:n', String(n)); } catch (e) { /* ไม่ขึ้นเลขบนเมนู */ }
    if (G.TeamShell && G.TeamShell.refresh) G.TeamShell.refresh();
  }
  function whole() { return C0.USES.need.every(function (x) { return D[x] === null || C0.ok(D[x]); }); }
  function wait(sec) { return C0.USES[sec].some(function (x) { return D[x] === undefined; }); }

  /* ══ ชิ้นส่วน ══ */
  function ctl(k, o) {
    var x = M.F[k], v = C[k]; o = o || {}; if (!x) return ''; if (v === undefined) { var s = D[GROUP[x.src]]; return '<span class="st' + (s && s.err ? ' w' : '') + '">' + (s && s.err ? 'โหลดไม่ได้' : '…') + '</span>'; }
    var ed = C[k] !== S[k] && x.src !== 'dev', c = (ed ? ' ed' : '') + (bad[k] ? ' er' : ''), a = ' data-k="' + esc(k) + '" aria-label="' + esc(x.t) + '"' + (bad[k] ? ' aria-invalid="true"' : '') + (o.off ? ' disabled' : '');
    if (x.ty === 'sw') return '<button type="button" class="sw' + (ed ? ' ed' : '') + '" role="switch" aria-checked="' + !!v + '"' + a + '></button>';
    if (x.ty === 'seg') return '<span class="seg" role="radiogroup" aria-label="' + esc(x.t) + '">' + x.opt.map(function (p) { return '<button type="button" role="radio" data-k="' + k + '" data-v="' + p[0] + '" aria-checked="' + (p[0] === v) + '">' + p[1] + '</button>'; }).join('') + '</span>';
    if (x.ty === 'sel') { var has = x.opt.some(function (p) { return String(p[0]) === String(v); }); return '<select class="inp' + c + '"' + a + '>' + (has ? '' : '<option value="' + esc(v) + '" selected>' + esc(v) + '</option>') + x.opt.map(function (p) { return '<option value="' + p[0] + '"' + (String(p[0]) === String(v) ? ' selected' : '') + '>' + p[1] + '</option>'; }).join('') + '</select>'; }
    if (x.ty === 'num') return '<input class="inp n' + c + '" inputmode="decimal" autocomplete="off" value="' + esc(v) + '"' + (x.blank ? ' placeholder="ว่าง"' : '') + a + '>' + (x.u && !o.bare ? '<span class="u">' + x.u + '</span>' : '');
    if (x.ty === 'time' || x.ty === 'date') return '<input class="inp' + (x.ty === 'time' ? ' t' : '') + c + '" type="' + x.ty + '" value="' + esc(v) + '"' + a + '>';
    return '<input class="inp x' + c + '" autocomplete="off" spellcheck="false" value="' + esc(v) + '" placeholder="' + esc(x.ph || '') + '"' + a + '>' + (x.ty === 'gps' ? '<button type="button" class="btn" data-here="' + k + '">ใช้ที่ยืนอยู่</button>' : '');
  }
  function ers(k) { return bad[k] ? '<div class="ers">' + esc(bad[k]) + '</div>' : ''; }
  function rw(k) { var x = M.F[k]; return '<div class="rw' + (x.ty === 'text' || x.ty === 'gps' || x.ty === 'seg' ? ' wide' : '') + '" data-row="' + k + '"><div><b>' + x.t + '</b>' + (x.h ? '<small>' + x.h + '</small>' : '') + '</div><div class="ct">' + ctl(k) + '</div>' + ers(k) + '</div>'; }
  function rows(a) { return '<div class="pan">' + a.map(rw).join('') + '</div>'; }
  function line(t, s, b, row) { return '<div class="rw"' + (row ? ' data-row="' + row + '"' : '') + '><div><b>' + t + '</b>' + (s ? '<small>' + s + '</small>' : '') + '</div><div class="ct">' + (b || '') + '</div></div>'; }
  function away(sec) { return '<div class="pan">' + C0.away(D).filter(function (g) { return g.sec === sec; }).map(function (g) { return line(g.t, esc(g.v), open(g.to, 'เปิด' + g.at), g.id); }).join('') + '</div>'; }
  function sub(t, s) { return '<h4 class="sub">' + t + (s ? '<small>' + s + '</small>' : '') + '</h4>'; }
  function carSt(i) { if (C['car.' + i] === undefined) return ''; var x = C0.carSt(i, C); return '<span class="st ' + x[0] + '">' + x[1] + '</span>'; }
  function cell(k) { return ctl(k) + ers(k); }
  /** ก้อนที่โหลดไม่ได้ในหมวดนี้ — บอกพร้อมปุ่มลองใหม่ ส่วนที่เหลือใช้ได้ตามปกติ */
  function broken(sec) { var seen = {}; return C0.USES[sec].filter(function (x) { var e = D[x] && D[x].err; if (!e || seen[e]) return false; return (seen[e] = 1); }).map(function (x) { return '<div class="pan">' + line('โหลดไม่ได้บางส่วน', esc(D[x].err), '<button type="button" class="btn sm" data-retry="' + x + '">ลองใหม่</button>') + '</div>'; }).join(''); }

  /** กดบันทึกครั้งเดียว = แถวเดียว ไม่ว่าแก้กี่ช่อง · โชว์ 5 ครั้งล่าสุด */
  function saves(a) { var o = []; a.forEach(function (x) { var l = o[o.length - 1]; if (l && l.at === x.at && l.by === x.by) l.t.push(x.t); else o.push({ at: x.at, by: x.by, t: [x.t] }); }); return o.slice(0, 5); }

  /* ══ หมวด ══ */
  var V = {
    need: function () {
      var n = C0.needs(D, C), L = saves(io.log());
      return '<div class="pan">' + (n.length ? n.map(function (x) { return '<div class="need"><div><b>' + esc(x[1]) + '</b><small>' + esc(x[2]) + '</small></div><button type="button" class="btn pri" data-jump="' + x[0] + '" data-sec="' + x[4] + '">' + x[3] + '</button></div>'; }).join('') : wait('need') ? '<div class="all">กำลังเช็ก…</div>' : whole() ? '<div class="all"><img src="' + ART + 'mascot-hello.webp" alt="" onerror="this.remove()"><b>ตั้งครบแล้ว</b>ถ้ามีอะไรขาดหรือขัดกัน จะขึ้นตรงนี้เอง</div>' : '<div class="all">ยังเช็กได้ไม่ครบ กดลองใหม่ด้านบน</div>') + '</div>' +
        (L.length ? sub('แก้ล่าสุด') + '<div class="pan">' + L.map(function (x) { return '<div class="rw"><div>' + x.t.map(function (t) { return '<b>' + esc(t) + '</b>'; }).join('') + '<small>' + esc(x.by) + '</small></div><span class="st nw">' + C0.when(x.at) + '</span></div>'; }).join('') + '</div>' : '');
    },
    ship: function () {
      return '<div class="pan"><table class="cards"><thead><tr><th>ขนส่ง</th><th>ตัดรอบรับไฟล์</th><th>รถออก</th><th></th></tr></thead><tbody>' + C0.CARS.map(function (c, i) { return '<tr data-row="cut.' + i + '" data-row2="car.' + i + '"><td><b>' + c + '</b></td><td data-l="ตัดรอบรับไฟล์">' + cell('cut.' + i) + '</td><td data-l="รถออก">' + cell('car.' + i) + '</td><td class="full" data-st="' + i + '">' + carSt(i) + '</td></tr>'; }).join('') + '</tbody></table></div>' +
        '<p class="s-note">ไฟล์เข้าก่อนตัดรอบส่งวันนี้ หลังตัดรอบเป็นของพรุ่งนี้ รถที่ออกก่อนเที่ยงแต่รับไฟล์ถึงบ่าย นับเป็นรถพรุ่งนี้เช้า ถ้าไฟล์ยังไม่มา แอปเตือน 30 นาทีก่อนตัดรอบ</p>' + rows(['cart', 'keep']) + away('ship');
    },
    shift: function () { return away('shift'); },
    fuel: function () {
      var a = C0.people(D).filter(function (p) { return C['w.fuel.' + p.id]; });
      return sub('ปั๊มและคลัง') + rows(['f.name', 'f.st', 'f.wh', 'f.rad']) + sub('เวลา') + rows(['f.open', 'f.lt', 'f.bk']) + sub('รอบส่ง HR') + rows(['f.end', 'f.due', 'f.dueat', 'f.hol']) + sub('บนเอกสาร') + rows(['f.co', 'f.s1', 'f.s2', 'f.rate']) +
        sub('คนเติมน้ำมัน', D.fuel && !D.fuel.err ? a.length + ' คน' : '') + '<div class="pan">' + line(a.length ? a.map(function (p) { return esc(p.name); }).join(' ') : 'ยังไม่มีใครในรายชื่อ', 'เลือกว่าใครไปและใครตรวจ ที่คนและหน้าที่', '<button type="button" class="btn sm" data-go="people">แก้รายชื่อ</button>') + line('ชื่อและรหัสบนใบ', 'ชื่อ-สกุล รหัส ตำแหน่ง ของคนในรายชื่อ', open('fuel/#set', 'เปิดเติมน้ำมัน')) + '</div>';
    },
    mail: function () { return rows(['mto', 'mcc', 'mlang', 'murl']) + '<div class="ct" style="justify-content:flex-start"><button type="button" class="btn" data-act="mail"' + (busy ? ' disabled' : '') + '>ส่งทดสอบ</button><span class="st ' + (mailMsg ? mailMsg[0] : '') + '" role="status">' + (mailMsg ? esc(mailMsg[1]) : 'เข้ากล่องเมลของทีมเอง ไม่ถึงผู้รับจริง') + '</span></div>'; },
    people: function () {
      var P = C0.people(D); if (!P.length) return '<div class="pan"><div class="all">' + (wait('people') ? 'กำลังโหลด…' : 'ยังไม่มีรายชื่อ เพิ่มคนที่ตารางกะหรือสมาชิกทีม') + '</div></div>' + away('people');
      return '<div class="pan"><table class="cards ppl"><thead><tr><th>ชื่อ</th><th>สิทธิ์</th><th>ไปเติมน้ำมัน</th><th>ตรวจใบน้ำมัน</th><th>เก็บแต้ม</th><th>รับเตือน</th></tr></thead><tbody>' + P.map(function (p) {
        return '<tr data-row="w.' + esc(p.id) + '"><td><b title="' + esc(p.full) + '">' + esc(p.name) + '</b></td><td data-l="สิทธิ์">' + (p.role ? C0.ROLE[p.role] : D.members ? 'ยังไม่มีบัญชี' : '…') + '</td><td data-l="ไปเติมน้ำมัน">' + (p.emp ? cell('w.fuel.' + p.id) : '<span class="st">ไม่อยู่ในตารางกะ</span>') +
          '</td><td data-l="ตรวจใบน้ำมัน">' + (p.role === 'head' ? '<span class="st">ได้เสมอ</span>' : M.F['w.chk.' + p.id] ? cell('w.chk.' + p.id) : '<span class="st">ไม่ได้</span>') + '</td><td data-l="เก็บแต้ม">' + (p.emp ? cell('w.pts.' + p.id) : '<span class="st">ไม่เก็บ</span>') + '</td><td data-l="รับเตือนในมือถือ">' + (!p.uid ? '<span class="st">ต้องมีบัญชีก่อน</span>' : p.push === null ? '<span class="st">' + (D.who && D.who.err ? 'โหลดไม่ได้' : '…') + '</span>' : p.push ? '<span class="st g">เปิดแล้ว</span>' : '<span class="st w">ยังไม่เปิด</span>') + '</td></tr>';
      }).join('') + '</tbody></table></div>' + away('people');
    },
    alert: function () {
      var g = '', P = C0.people(D).filter(function (p) { return p.uid; }), no = P.filter(function (p) { return p.push === false; });
      return '<div class="pan"><table class="cards alerts"><thead><tr><th>เรื่อง</th><th>เมื่อไหร่</th><th class="r">เตือน</th></tr></thead><tbody>' + C0.AL.map(function (k) {
        var x = M.F[k], on = C['on.' + k] !== false, h = x.g !== g ? '<tr class="gr"><td colspan="3">' + x.g + '</td></tr>' : ''; g = x.g;
        return h + '<tr data-row="' + k + '" class="' + (on ? '' : 'off') + '"><td><b>' + x.t + '</b><small>เตือน' + x.who + '</small></td><td class="at"><div class="ct"><span class="st">' + x.pre + '</span>' + ctl(k, { off: !on }) + '</div>' + ers(k) + '</td><td class="r swc">' + ctl('on.' + k) + '</td></tr>';
      }).join('') + '</tbody></table></div>' + (D.who && !D.who.err && P.length ? '<div class="pan">' + line('เปิดรับเตือนแล้ว ' + (P.length - no.length) + ' จาก ' + P.length + ' คน', no.length ? no.map(function (p) { return esc(p.name); }).join(' ') + ' ยังไม่เปิด ต้องกดเองในมือถือของเขา' : 'ครบทุกคน') + '</div>' : '');
    },
    pts: function () { return rows(['p.on', 'p.start']) + sub('ได้แต้มจาก') + rows(['p.close', 'p.closeH', 'p.orders', 'p.ot', 'p.pick']) + sub('เพดาน') + rows(['p.cap', 'p.budget']) + sub('โบนัสทีม') + rows(C['p.team'] ? ['p.team', 'p.tpts', 'p.tpct'] : ['p.team']) + sub('แก้ในหน้าของมัน') + away('pts'); },
    goal: function () {
      var m = today().slice(0, 7), y = +m.slice(0, 4), n = +m.slice(5, 7), prev = n === 1 ? y - 1 + '-12' : y + '-' + (n < 11 ? '0' : '') + (n - 1);
      return sub('เป้า KPI ทีม', 'เดือนก่อนหน้าใช้เป้าเดิม ผลเก่าไม่เปลี่ยน') + '<div class="pan"><div class="rw"><div><b>เริ่มใช้เป้าตั้งแต่เดือน</b></div><div class="ct"><select class="inp" id="s-from" aria-label="เริ่มใช้เป้าตั้งแต่เดือน">' + [prev, m, C0.nextM(m)].map(function (x) { return '<option value="' + x + '"' + (x === D.kpiFrom ? ' selected' : '') + '>' + C0.mth(x) + '</option>'; }).join('') + '</select></div></div>' + ['g.fit', 'g.lo', 'g.hi', 'g.fin', 'g.ot', 'g.ont', 'g.acc', 'g.cost'].map(rw).join('') + '</div><p class="s-note" id="s-try">' + tryLine() + '</p>' + rows(['g.cut']) + sub('ผลของแอป', 'ใช้ในแท็บผลของแอปของหน้า KPI ทีม') + rows(['v.cost', 'v.self', 'v.from']) + sub('ค่าแรง', 'เก็บในเครื่องนี้เท่านั้น ไม่ขึ้นแอป') + rows(['dev.os', 'dev.otr']);
    },
    link: function () {
      return '<div class="pan"><table class="cards links"><thead><tr><th>ลิงก์</th><th>ใช้ล่าสุด</th><th></th></tr></thead><tbody>' + C0.LINKS.map(function (l) {
        var s = D.links && !D.links.err ? D.links[l.k] : D.links, on = s && s.at, mine = on && io.link.mine(l.k), b = function (a, t, c) { return '<button type="button" class="btn sm' + (c || '') + '" data-lk="' + a + '" data-i="' + l.k + '"' + (busy ? ' disabled' : '') + '>' + t + '</button>'; }, su = sure.split('.'), is = su[0] === l.k ? su[1] : '';
        return '<tr data-row="lk.' + l.k + '" class="' + (on ? '' : 'off') + '"><td><b>' + l.t + '</b><small>' + l.s + (on && !mine ? ' สร้างจากเครื่องอื่น คัดลอกจากเครื่องนี้ไม่ได้' : '') + '</small></td><td class="full nw"><span class="st' + (s && s.err ? ' w' : '') + '">' + (!s ? '…' : s.err ? 'โหลดไม่ได้' : on ? (s.used ? C0.when(s.used) : 'ยังไม่มีใครเปิด') : 'ปิดอยู่') + '</span></td><td class="full"><div class="ct">' +
          (!s || s.err ? '' : on ? (mine ? b('copy', 'คัดลอก', ' pri') : '') + b('new', is === 'new' ? 'ลิงก์เดิมจะใช้ไม่ได้ กดอีกครั้ง' : 'เปลี่ยนลิงก์', is === 'new' ? ' bad' : '') + b('off', is === 'off' ? 'กดอีกครั้งเพื่อปิด' : 'ปิด', is === 'off' ? ' bad' : '') : b('on', 'เปิดลิงก์')) + '</div></td></tr>';
      }).join('') + '</tbody></table></div>';
    },
    dev: function () {
      var P = { 'ios-install': 'ติดตั้งแอปลงหน้าจอโฮมก่อน แล้วเปิดจากไอคอน Outbound', denied: 'เครื่องนี้ปิดเตือนของแอปไว้ เปิดในการตั้งค่าเบราว์เซอร์ก่อน', none: 'เบราว์เซอร์นี้รับเตือนไม่ได้ ลองเปิดใน Chrome' }[push.sup];
      return '<div class="pan">' + rw('dev.theme') + (P ? line('รับเตือนบนเครื่องนี้', P, '', 'dev.push') : rw('dev.push')) + '</div>' + sub('ยิงตรวจและพิมพ์') + rows(['dev.name', 'dev.snd', 'dev.vox'].concat(C['dev.gun'] === undefined ? [] : ['dev.gun'], ['dev.print'])) + sub('วิดีโอโต๊ะแพ็ก') + '<div class="pan">' + rw('dev.cam') + (C['dev.cam'] ? rw('dev.days') : '') + line('กล้องและโฟลเดอร์ที่เก็บ', 'เลือกที่หน้ายิงตรวจของเครื่องนี้', open('scan/#set', 'เปิดยิงตรวจสินค้า')) + '</div>';
    },
    back: function () {
      var b = D.backup, good = b && b.used && Date.now() - Date.parse(b.used) < 36 * 36e5, w = b === undefined ? '…' : b && b.err ? 'โหลดไม่ได้' : !b ? 'ยังไม่ได้ตั้ง' : !b.used ? 'สร้างรหัสแล้ว สคริปต์ยังไม่เคยสำรอง' : 'ล่าสุด ' + C0.when(b.used);
      return '<div class="pan">' + line('สำรองไป Google Drive ทุกคืน', 'ทำเองตอนตี 2', '<span class="st ' + (good ? 'g' : b === undefined ? '' : 'w') + '">' + w + '</span>' + (good || b === undefined ? '' : open('#setup', b && b.at ? 'เช็กวิธีตั้ง' : 'ตั้งสำรอง')), 'act.1') +
        '<div class="rw" data-row="act.0"><div><b>ดาวน์โหลดไฟล์สำรอง</b><small>' + (backMsg ? esc(backMsg) : 'ข้อมูลทั้งชุดตอนนี้ ไม่รวมรูป') + '</small></div><div class="ct"><button type="button" class="btn sm" data-act="file"' + (busy ? ' disabled' : '') + '>ดาวน์โหลด</button></div></div>' +
        '<details data-row="act.2"><summary>กู้ข้อมูลและของที่ทำครั้งเดียว<small>ปกติไม่ต้องเปิด</small></summary>' + line('กู้ตารางกะและสมุดกะ', 'แทนข้อมูลตอนนี้ทั้งชุด มีถามยืนยันก่อน', open('#setup', 'เปิดหน้ากู้ข้อมูล')) + fillRow() + line('ต่อสำรองเข้า Drive ใหม่', 'เมื่อเปลี่ยนบัญชี Google', open('#setup', 'สร้างรหัส')) + line('กู้เฉพาะเติมน้ำมัน', '', open('fuel/#set', 'เปิดเติมน้ำมัน')) + line('กู้เฉพาะคลังของใช้', '', open('store/', 'เปิดคลังของใช้')) + '</details></div>';
    },
  };
  /** กู้ออเดอร์: เลือกไฟล์ → บอกว่าหายไปกี่ใบ → กดเติม */
  function fillRow() {
    var f = fill || {}, b = function (a, t, c) { return '<button type="button" class="btn sm' + (c || '') + '" data-act="' + a + '"' + (busy ? ' disabled' : '') + '>' + t + '</button>'; };
    return line('กู้ออเดอร์', '<span role="status">' + esc(f.t || 'เติมเฉพาะใบที่หายไป ใบที่มีอยู่ไม่เปลี่ยน') + '</span>', f.go ? b('fillNo', 'ยกเลิก') + b('fillOk', f.go, ' pri') : b('fillPick', 'เลือกไฟล์'));
  }
  var SAY = { dev: 'มีผลกับเครื่องนี้เครื่องเดียว ใช้ทันที', link: 'คนที่มีลิงก์เปิดได้เลย ไม่ต้องล็อกอิน' };

  /** ถ้าใช้เป้านี้กับ 6 เดือนที่ผ่านมา จะออกมาเป็นอย่างไร — เห็นก่อนกดบันทึก */
  function tryLine() {
    var K = G.TeamKpi, lo = +C['g.lo'], hi = +C['g.hi'], fit = +C['g.fit']; if (C['g.lo'] === undefined || !kpiOld) return ''; if (!K.goalOk('load', { lo: lo, hi: hi }) || !K.goalOk('fit', { v: fit })) return 'ออเดอร์ต่อคนยังใส่ไม่ถูก';
    try {
      var L = K.merge(K.appDays(roster, today()), K.oldDays(kpiOld)), ms = K.months(L).slice(-6); if (!ms.length) return '';
      return 'ถ้าใช้ ' + lo + '–' + hi + ' กับเดือนที่ผ่านมา ' + ms.map(function (m) { var r = K.month(L, m, { lo: lo, hi: hi }, fit); return '<b class="nw">' + K.name(m) + ' ' + (r.diag === 'short' ? 'ขาด ' + r.gap : r.diag === 'over' ? 'เกิน ' + r.gap : r.diag === 'mis' ? 'ไม่ตรงวัน' : r.diag === 'ok' ? 'พอดี' : '–') + '</b>'; }).join(' ');
    } catch (e) { return ''; }
  }

  /* ══ วาด ══ */
  function list() {
    var n = C0.needs(D, C).length;
    $('s-list').innerHTML = C0.SEC.map(function (g) { return (g[0] ? '<p>' + g[0] + '</p>' : '') + '<div class="grp">' + g[1].map(function (s) { return '<button type="button" class="li" data-go="' + s[0] + '" aria-current="' + (s[0] === at && !q) + '">' + pic(s[0]) + '<span><b>' + s[1] + '</b><small>' + esc(s[0] === 'need' && wait('need') && !n ? 'กำลังเช็ก' : C0.sum(s[0], D, C)) + '</small></span>' + (s[0] === 'need' && n ? '<i>' + n + '</i>' : '') + '<span class="go" aria-hidden="true">›</span></button>'; }).join('') + '</div>'; }).join('');
  }
  function hl(t) { var w = C0.norm(q).split(' ').filter(Boolean)[0] || '', i = C0.norm(t).indexOf(w); return i < 0 || !w ? esc(t) : esc(t.slice(0, i)) + '<mark>' + esc(t.slice(i, i + w.length)) + '</mark>' + esc(t.slice(i + w.length)); }
  function results() {
    var h = C0.hits(q, D, C, M); pick = Math.min(pick, Math.max(0, h.length - 1));
    main.innerHTML = '<div class="s-wrap"><div class="pan">' + (h.length ? h.map(function (x, i) { return '<button type="button" class="hit' + (i === pick ? ' at' : '') + '" data-jump="' + esc(x.row) + '" data-sec="' + x.sec + '">' + pic(x.sec) + '<span><b>' + hl(x.t) + '</b><small>' + C0.NAME[x.sec] + '</small></span><output>' + esc(x.v) + '</output></button>'; }).join('') : '<div class="all"><b>ไม่พบ ' + esc(q) + '</b>ลองคำสั้นลง เช่น รถ เตือน ลิงก์ แต้ม</div>') + '</div></div>';
  }
  function draw() { main.innerHTML = '<div class="s-wrap"><div class="hd"><h3>' + C0.NAME[at] + '</h3>' + (SAY[at] ? '<span>' + SAY[at] + '</span>' : '') + '</div>' + broken(at) + V[at]() + '</div>'; }
  /** keep = ข้อมูลเพิ่งมา คนอาจกำลังพิมพ์อยู่ — วาดใหม่แล้วคืนเคอร์เซอร์กับหน้าที่พับไว้ให้ */
  function paint(keep) {
    var a = D0.activeElement, k = keep && a && main.contains(a) ? a.dataset.k : '', s = null, op = keep && main.querySelector('details[open]'); try { s = k && a.selectionStart; } catch (e) { s = null; }
    app.classList.toggle('finding', !!q); $('s-qx').hidden = !q; $('s-ttl').textContent = wide.matches || app.classList.contains('home') ? 'ตั้งค่า' : C0.NAME[at]; list(); if (q) results(); else draw(); bar();
    if (op) { var d = main.querySelector('details'); if (d) d.open = true; } if (k) { var e = at_(k); if (e) { e.focus({ preventScroll: true }); try { if (typeof s === 'number') e.setSelectionRange(s, s); } catch (x) { /* ช่องเวลาไม่มีเคอร์เซอร์ */ } } }
  }
  function at_(k) { return [].filter.call(main.querySelectorAll('[data-k]'), function (e) { return e.dataset.k === k; })[0]; }
  function bar() {
    var d = dirty(), t = $('s-t'); $('s-bar').hidden = !d.length; if (!d.length) { err = ''; return; }
    $('s-n').textContent = busy ? 'กำลังบันทึก…' : 'แก้ไว้ ' + d.length + ' ช่อง ยังไม่บันทึก'; t.className = err ? 'er' : ''; t.textContent = err || d.slice(0, 3).map(function (k) { return C0.what(k, S, C, M.F); }).join(', ') + (d.length > 3 ? ' และอีก ' + (d.length - 3) + ' ช่อง' : ''); $('s-ok').disabled = $('s-x').disabled = busy;
  }

  /* ══ ไปหมวด ══ มือถือ: กดกลับของเครื่องพากลับมารายการ ไม่ออกจากหน้า */
  function light(row) {
    var e = [].filter.call(main.querySelectorAll('[data-row]'), function (x) { return x.dataset.row === row || x.dataset.row2 === row; })[0], p = /^w\.(fuel|pts|chk)\.(.+)$/.exec(row); if (!e && p) return light('w.' + p[2]); if (!e) return; want = ''; if (e.tagName === 'DETAILS') e.open = true;
    e.scrollIntoView({ block: 'center' }); e.classList.add('lit'); setTimeout(function () { e.classList.remove('lit'); }, 2500); var i = at_(row); if (i && wide.matches) i.focus({ preventScroll: true });
  }
  function show(s, row) { at = s; q = ''; $('s-q').value = ''; sure = ''; app.classList.remove('home'); app.classList.add('in'); if (s === 'goal') oldKpi(); paint(); main.scrollTop = 0; if (!wide.matches) G.scrollTo(0, 0); want = row || ''; if (row) setTimeout(function () { light(row); }, 30); }
  function home() { app.classList.add('home'); app.classList.remove('in'); q = ''; $('s-q').value = ''; at = 'need'; paint(); G.scrollTo(0, 0); }
  function go(s, row) { var h = '#' + s + (row ? '/' + encodeURIComponent(row) : ''), first = app.classList.contains('home') && !wide.matches; G.history[first ? 'pushState' : 'replaceState'](first ? { in: 1 } : G.history.state, '', h); show(s, row); }
  function back() { if (G.history.state && G.history.state.in) G.history.back(); else { G.history.replaceState(null, '', G.location.pathname + G.location.search); home(); } }
  function route() { var h = G.location.hash.slice(1), i = h.indexOf('/'), s = i < 0 ? h : h.slice(0, i), r = ''; try { r = i < 0 ? '' : decodeURIComponent(h.slice(i + 1)); } catch (e) { r = ''; } if (V[s]) show(s, r); else if (wide.matches) show('need'); else home(); }

  /* ══ แก้ ══ */
  function set(k, v, redraw) {
    if (M.F[k].src === 'dev') return setDev(k, v);
    C[k] = v; delete bad[k]; err = ''; if (redraw) { bad[k] = C0.check(k, C, M.F, D.demo); if (!bad[k]) delete bad[k]; paint(); } else { list(); bar(); }
  }
  async function setDev(k, v) {
    var n = k.slice(4), m = C0.check(k, Object.assign({}, C, (function (o) { o[k] = v; return o; })({})), M.F, D.demo); C[k] = v; if (m) { bad[k] = m; return paint(); } delete bad[k];
    if (n === 'push') {
      if (busy) return; busy = true; paint(); try { var P = G.TeamPush.create(io.rem(), gate.demo()); await (v ? P.on() : P.off()); push.on = v; toast(v ? 'เปิดรับเตือนในเครื่องนี้แล้ว' : 'ปิดรับเตือนในเครื่องนี้แล้ว'); } catch (e) { toast(io.text(e)); } busy = false; push.sup = G.TeamRemind.support(gate.demo()); dev(); return changed();
    }
    if (!io.dev.set(n, v)) { dev(); take(); paint(); return toast(n === 'name' ? 'ใส่ชื่อเครื่องก่อน' : 'ตั้งชื่อเครื่องนี้ก่อน'); }
    S[k] = C[k]; paint(); toast('ใช้กับเครื่องนี้แล้ว');
  }
  function dev() { io.dev.read(push.on); if (!(G.ScanDev.small() || D.dev.gun)) delete D.dev.gun; }

  /* ══ บันทึก ══ */
  async function save() {
    var d = dirty(); if (!d.length || busy) return; var no = d.concat(['g.lo', 'g.hi', 'f.lt', 'p.start'].filter(function (k) { return d.indexOf(k) < 0 && C[k] !== undefined && d.some(function (x) { return x.slice(0, 2) === k.slice(0, 2); }); })).filter(function (k) { var m = C0.check(k, C, M.F, D.demo); if (m) bad[k] = m; else delete bad[k]; return !!m; });
    if (no.length) { go(M.F[no[0]].sec, no[0].replace(/^on\./, '')); return toast('มี ' + no.length + ' ช่องที่ยังใส่ไม่ถูก'); }
    busy = true; err = ''; bar(); var was = Object.assign({}, S), now = Object.assign({}, C), r = null;
    try { r = await io.save(d, was, now, M); } catch (e) { err = io.text(e); }
    busy = false; take(); if (r) {
      r.clash.forEach(function (k) { bad[k] = 'มีคนแก้เป็น ' + (C0.say(k, S, M.F) || 'ค่าอื่น') + ' ไปก่อน กดบันทึกอีกครั้งถ้าจะใช้ค่าที่ใส่ไว้'; });
      if (r.bad.length) err = r.bad.map(function (x) { return x[0] + ' บันทึกไม่ได้ ' + x[1]; }).join(' ');
      if (r.ok.length) toast('บันทึกแล้ว ' + r.ok.length + ' ช่อง'); if (r.clash.length) { note(); return go(M.F[r.clash[0]].sec, r.clash[0].replace(/^on\./, '')); }
    }
    paint(true); note();
  }

  /* ══ ปุ่ม ══ */
  async function link(k, how) {
    if (how === 'copy') return copy(io.link.words(k), 'คัดลอกแล้ว วางส่งได้เลย', 'กดค้างที่ลิงก์นี้แล้วคัดลอก'); if (how !== 'on' && sure !== k + '.' + how) { sure = k + '.' + how; return paint(); }
    sure = ''; busy = true; paint(); try { await io.link.set(k, how === 'off' ? 'off' : 'on'); busy = false; paint(); if (how === 'off') toast('ปิดลิงก์แล้ว'); else copy(io.link.words(k), (how === 'new' ? 'เปลี่ยนแล้ว' : 'เปิดแล้ว') + ' คัดลอกลิงก์ให้แล้ว', (how === 'new' ? 'เปลี่ยนแล้ว' : 'เปิดแล้ว') + ' กดคัดลอกอีกครั้ง'); } catch (e) { busy = false; paint(); toast(io.text(e)); }
  }
  async function copy(t, yes, no) { try { await G.navigator.clipboard.writeText(t); toast(yes); } catch (e) { var a = D0.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; D0.body.appendChild(a); a.select(); var ok = false; try { ok = D0.execCommand('copy'); } catch (x) { ok = false; } a.remove(); toast(ok ? yes : no); } }
  var ACT = {
    mail: async function () {
      var u = String(C.murl || '').trim(), m = C0.check('murl', C, M.F, D.demo); if (!u && !D.demo) { mailMsg = ['w', 'ใส่ลิงก์สคริปต์ก่อน ถึงจะส่งจากแอปได้']; return paint(); } if (m) { bad.murl = m; return paint(); }
      busy = true; mailMsg = ['', 'กำลังส่ง…']; paint(); try { mailMsg = ['g', 'ส่งเข้า ' + (await io.mailTest(u)) + ' แล้ว เปิดดูในกล่องเมลได้เลย']; } catch (e) { mailMsg = ['w', io.text(e)]; } busy = false; paint();
    },
    file: async function () {
      busy = true; backMsg = 'กำลังรวมข้อมูล…'; paint(); try { var f = await io.file(), u = G.URL.createObjectURL(new G.Blob([f.text], { type: 'application/json' })), a = D0.createElement('a'); a.href = u; a.download = f.name; D0.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { G.URL.revokeObjectURL(u); }, 2000); backMsg = f.miss.length ? 'โหลดแล้ว แต่ขาด ' + f.miss.join(' ') + ' ลองกดอีกครั้ง' : 'โหลดแล้ว เก็บไว้นอกเครื่องนี้ด้วย'; } catch (e) { backMsg = io.text(e); } busy = false; paint(true);
    },
  };
  /** ไฟล์ที่เลือกไว้ → ลองดูก่อนว่าจะเติมอะไร ยังไม่ลงจริง */
  async function fillTry(file) {
    busy = true; fill = { t: 'กำลังเทียบกับข้อมูลตอนนี้…' }; paint(true);
    try { var f = io.orders(await file.text()), n = await io.refill(f, true), miss = (n.label ? ' ' + n.label.toLocaleString() + ' ใบ' : '') + (n.item ? ' สินค้า ' + n.item.toLocaleString() + ' รายการ' : ''); fill = { t: 'ไฟล์ ' + C0.when(f.made) + ' มี ' + f.n.toLocaleString() + ' ใบ ' + (miss ? 'ที่หายไปจากระบบคือ' + miss : 'ในระบบยังอยู่ครบ ไม่ต้องกู้'), f: f, go: miss ? 'เติมที่หายไป' : '' }; } catch (e) { fill = { t: io.text(e) }; }
    busy = false; paint(true);
  }
  Object.assign(ACT, {
    fillPick: function () { var i = $('s-fill') || D0.body.appendChild(D0.createElement('input')); i.id = 's-fill'; i.type = 'file'; i.accept = '.json,application/json'; i.hidden = true; i.value = ''; i.onchange = function () { if (i.files[0]) fillTry(i.files[0]); }; i.click(); },
    fillNo: function () { fill = null; paint(true); },
    fillOk: async function () {
      var f = fill.f; busy = true; fill = { t: 'กำลังเติม…' }; paint(true); try { var n = await io.refill(f, false, function (p) { fill.t = 'กำลังเติม ' + p + '%'; paint(true); }); fill = { t: 'เติมแล้ว ' + n.label.toLocaleString() + ' ใบ ประวัติยิงตรวจ ' + n.ev.toLocaleString() + ' รายการ' }; toast('กู้ออเดอร์แล้ว'); io.reload('scan'); } catch (e) { fill = { t: 'เติมได้บางส่วน เลือกไฟล์เดิมอีกครั้งเพื่อทำต่อ (' + io.text(e) + ')' }; }
      busy = false; paint(true);
    },
  });
  function here(k, b) {
    if (!G.navigator.geolocation) return toast('เครื่องนี้หาตำแหน่งไม่ได้'); b.disabled = true; b.textContent = 'กำลังหา…';
    G.navigator.geolocation.getCurrentPosition(function (p) { set(k, p.coords.latitude.toFixed(6) + ', ' + p.coords.longitude.toFixed(6), true); toast('ได้ตำแหน่งแล้ว คลาดเคลื่อนราว ' + Math.round(p.coords.accuracy) + ' เมตร'); }, function () { paint(); toast('หาตำแหน่งไม่ได้ อนุญาตตำแหน่งให้เบราว์เซอร์ก่อน'); }, { enableHighAccuracy: true, timeout: 15000 });
  }
  async function oldKpi() { if (kpiOld) return; try { var r = (await db.kvGet(['kpi/old']))[0]; kpiOld = (r && r.v) || {}; } catch (e) { kpiOld = {}; } var t = $('s-try'); if (t) t.innerHTML = tryLine(); }

  app.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b || b.disabled) return; var d = b.dataset;
    if (d.go) return go(d.go); if (d.jump) return go(d.sec || M.F[d.jump].sec, d.jump); if (d.lk) return link(d.i, d.lk); if (d.act) return ACT[d.act](); if (d.here) return here(d.here, b); if (d.retry) { io.reload(d.retry); return paint(); }
    if (b.classList.contains('sw')) { set(d.k, !C[d.k], true); var z = at_(d.k); return z && z.focus({ preventScroll: true }); } if (d.v !== undefined && d.k) return set(d.k, d.v, true);
    if (b.id === 's-back') return back(); if (b.id === 's-qx') { q = ''; $('s-q').value = ''; $('s-q').focus(); return paint(); }
    if (b.id === 's-x') { dirty().forEach(function (k) { C[k] = S[k]; }); bad = {}; err = ''; toast('ย้อนกลับเป็นค่าเดิมแล้ว'); return paint(); } if (b.id === 's-ok') return save();
  });
  main.addEventListener('input', function (e) {
    var k = e.target.dataset.k; if (!k || e.target.tagName === 'SELECT' || M.F[k].src === 'dev') return; set(k, e.target.value, false); e.target.classList.toggle('ed', C[k] !== S[k]);
    var i = k.split('.')[1], s = /^c(ut|ar)\./.test(k) && main.querySelector('[data-st="' + i + '"]'); if (s) s.innerHTML = carSt(i); if (at === 'goal') { var t = $('s-try'); if (t) t.innerHTML = tryLine(); }
  });
  main.addEventListener('change', function (e) {
    if (e.target.id === 's-from') { D.kpiFrom = e.target.value; return changed(); } var k = e.target.dataset.k; if (!k) return; if (e.target.tagName === 'SELECT' || M.F[k].src === 'dev') return set(k, e.target.value, true);
    var m = C0.check(k, C, M.F, D.demo); if (m) bad[k] = m; else delete bad[k]; var r = e.target.closest('td') || e.target.closest('[data-row]'), o = r.querySelector('.ers'); if (o) o.remove(); e.target.classList.toggle('er', !!m); e.target.setAttribute('aria-invalid', String(!!m)); if (m) r.insertAdjacentHTML('beforeend', ers(k));
  });
  $('s-q').addEventListener('input', function () { q = this.value.trim(); pick = 0; paint(); });
  $('s-q').addEventListener('keydown', function (e) {
    var h = main.querySelectorAll('.hit'); if (e.key === 'Escape') { q = ''; this.value = ''; paint(); } else if (q && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); pick = Math.max(0, Math.min(h.length - 1, pick + (e.key === 'ArrowDown' ? 1 : -1))); results(); var x = main.querySelector('.hit.at'); if (x) x.scrollIntoView({ block: 'nearest' }); } else if (q && e.key === 'Enter' && h[pick]) h[pick].click();
  });
  D0.addEventListener('keydown', function (e) { if (e.key === '/' && !/INPUT|SELECT|TEXTAREA/.test(D0.activeElement.tagName) && io) { e.preventDefault(); $('s-q').focus(); } });
  D0.addEventListener('click', function (e) { if (io && e.target.closest('[data-tsh-theme],[data-tsh=theme]')) setTimeout(function () { dev(); take(); paint(true); }, 0); });
  wide.addEventListener('change', function () { if (!io) return; if (wide.matches && app.classList.contains('home')) { app.classList.remove('home'); app.classList.add('in'); } paint(); });
  G.addEventListener('popstate', function () { if (io) route(); });
  G.addEventListener('beforeunload', function (e) { if (io && dirty().length) { e.preventDefault(); e.returnValue = ''; } });

  function stop(t, h) { app.classList.remove('home'); app.classList.add('in'); $('s-list').innerHTML = ''; main.innerHTML = '<div class="s-wrap"><div class="pan"><div class="all"><b>' + t + '</b>' + h + '</div></div></div>'; $('s-q').disabled = true; }
  async function boot() {
    var r = await gate.ready; db = r.db; if (r.role !== 'head') return stop('หน้านี้สำหรับหัวหน้า', '<a class="btn" href="../' + gate.q() + '">กลับหน้าแรก</a>');
    roster = read(); io = G.SetupIo.create({ db: db, demo: gate.demo(), me: function () { return gate.name(); }, today: today(), roster: function () { return roster; }, changed: changed }); D = io.D; push.sup = G.TeamRemind.support(gate.demo());
    dev(); take(); route(); loadedAt = Date.now(); io.load();
    G.TeamRemind.device(gate.demo(), '../').then(function (x) { push.on = !!x; dev(); changed(); }, function () { /* ถือว่ายังไม่เปิด */ });
    db.onChange(function (row) { if (!busy && row && Object.keys(G.SetupIo.K).some(function (k) { return G.SetupIo.K[k] === row.k; })) io.reload('kv'); });
    sync = G.TeamSync.create({ ready: gate.ready, project: function () { return gate.demo() ? 'demo' : ((G.TEAM_CONFIG && G.TEAM_CONFIG.url) || ''); }, key: G.TeamSync.STATE,
      store: { getItem: function (k) { try { return G.localStorage.getItem(k); } catch (e) { return null; } }, setItem: function (k, v) { try { G.localStorage.setItem(k, v); } catch (e) { /* เต็ม */ } } },
      me: function () { return gate.name(); }, get: read, put: function (d) { var o = JSON.parse(JSON.stringify(d || {})); o.savedAt = Date.now(); try { G.localStorage.setItem(RK, JSON.stringify(o)); } catch (e) { /* เต็ม */ } roster = D.roster = o; changed(); return {}; },
      ask: function (m) { return G.confirm(m); }, canApply: function () { return true; }, status: function (st, i) { $('s-state').textContent = st === 'offline' || st === 'error' || st === 'login' ? '⚠ ' + ((i && i.error) || 'ต่อเน็ตไม่ได้') : ''; } });
    sync.start();
    D0.addEventListener('visibilitychange', function () { if (D0.hidden || busy || Date.now() - loadedAt < 60000) return; loadedAt = Date.now(); sync.poll(); io.load(); });      // กลับมาดูอีกที ค่าอาจถูกแก้จากเครื่องอื่น
    G.addEventListener('storage', function (e) { if (e.key === RK) { roster = D.roster = read(); changed(); } });
  }
  G.SetupApp = { state: function () { return { at: at, S: S, C: C, D: D, dirty: dirty(), bad: bad }; } };
  boot();
})(window);
