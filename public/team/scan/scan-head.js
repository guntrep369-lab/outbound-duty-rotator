/**
 * @file scan-head.js — ภาพรวม (เหลือกี่ใบ · ต้องจัดการ · หาใบ · โลจิสแจ้งในแชท) · โหลดไฟล์ · ตั้งค่า · ประวัติใบ + วิดีโอ
 *
 * ทุกคนดูได้ · ยกเลิก เลื่อน กลับมาส่ง ตรวจใหม่ จับคู่บาร์โค้ด = หัวหน้า / หัวหน้ากะ · เวลารถ ขนาดกล่อง วันเก็บข้อมูล = หัวหน้า
 * ไม่มีตัวเลขแยกรายคน — ประวัติใบบอกชื่อเครื่อง ไม่จัดอันดับใคร
 * ScanHead.create(A) → {paint(หน้า), act(ชื่อ, ปุ่ม), submit(ฟอร์ม), story(ใบ), match(บาร์โค้ด), closed()}
 */
(function (G) {
  'use strict';

  const C = G.ScanCore, V = G.ScanView, esc = V.esc;
  const tag = (c, t) => '<span class="sc-tag ' + c + '">' + t + '</span>', code = (s) => '<span class="sc-code">' + esc(s) + '</span>';

  function create(A) {
    const D = G.document, $ = A.$, btn = (act, t, x, c) => '<button type="button" class="btn sm' + (c ? ' ' + c : '') + '" data-act="' + act + '"' + (x || '') + '>' + t + '</button>';
    let chip = 'left', car = '', q = '', far = null, more = 150, file = null, turn = 0, urls = [], sid = '', looking = false, form = false, link = null;
    const db = () => A.db, names = (list) => list.map((i) => esc(V.nm(db(), i.s)) + (i.q > 1 ? ' <b>×' + i.q + '</b>' : '')).join(' · ');
    /** เลขใบ + กล่องที่เท่าไร (เจ้าที่หลายกล่องใช้เลขเดียวกัน) */
    const no = (u) => esc(u.code) + (u.lab ? ' ' + esc(u.lab) : '');
    /** วาดเมื่อเปลี่ยนจริง — ช่องที่กำลังกด / เลื่อนอยู่ไม่กระโดด */
    const put = (id, h) => { const e = $(id); if (e.shown !== h) { e.shown = h; e.innerHTML = h; } };

    /* ══ ภาพรวม ══ */
    const kind = (u) => (u.pull ? 'pull' : C.dead(u) ? 'off' : u.st === 'wait' ? (u.open ? 'open' : '') : u.st);
    function truck(car, t, left) {
      if (!t) return A.head ? '<button type="button" class="sc-lk" data-go="set">ตั้งเวลารถ</button>' : '';
      const p = t.split(':'), d = new Date(A.now()), m = +p[0] * 60 + +p[1] - d.getHours() * 60 - d.getMinutes(), h = Math.abs(m), s = (h >= 60 ? Math.floor(h / 60) + ' ชม. ' : '') + h % 60 + ' นาที';
      return A.when(car) + ' ' + esc(t) + (left ? m >= 0 ? ' <b>อีก ' + s + '</b>' : ' <b class="bad">เลยมา ' + s + '</b>' : '');
    }
    /** จะทันรถไหม: ความเร็วทั้งทีมชั่วโมงล่าสุด ทำเจ้าที่รถมาก่อนให้หมดก่อน */
    function sum() {
      const T = A.y.st().conf.trucks || {}, L = C.byTruck(C.lanes(db(), A.CARS, A.today()), T), cut = {}, d = new Date(A.now()), now = d.getHours() * 60 + d.getMinutes(), p = C.pace(db().L, A.now());
      const go = L.filter((l) => { const m = C.mins(T[l.car]); if (m === null || !l.left || m <= now) return false; cut[l.car] = m; return true; }), z = C.queue(go, p.each, p.st, now, cut), hm = (m) => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(Math.floor(m) % 60).padStart(2, '0');
      const verd = (l) => { const x = p.hour && z.rows.find((r) => r.car === l.car); return !x ? '' : x.ok ? '<i class="sc-tag ok">ทัน เสร็จราว ' + hm(x.at) + '</i>' : '<i class="sc-tag bad">ไม่ทัน ขาดราว ' + x.short + ' ใบ</i>'; };
      const say = !go.length ? '' : !p.hour ? 'ตรวจครบ 5 ใบในชั่วโมงนี้ก่อน ถึงจะบอกได้ว่าทันรถไหม' : 'ชั่วโมงล่าสุดทั้งทีมตรวจได้ราว <b>' + Math.round(p.hour) + ' ใบ</b> จาก ' + p.st + ' เครื่อง' + (z.need > p.st ? ' · <b class="bad">ถ้าจะให้ทันทุกคัน ต้องยิงพร้อมกัน ' + z.need + ' เครื่อง</b>' : L.some((l) => l.left && C.mins(T[l.car]) !== null && !cut[l.car]) ? '' : ' · <b class="ok">ทันทุกคัน</b>');
      put('a-sum', L.map((l) => '<div class="sc-lane"><div class="nm"><b>' + l.car + '</b>' + verd(l) + '<span>' + truck(l.car, T[l.car], l.left) + '</span></div><div class="lf"><b>' + (l.total ? l.left ? l.left : 'ครบ' : '–') + '</b><span>' + (l.total ? (l.left ? 'เหลือ ' : '') + 'จาก ' + l.total : 'ยังไม่มีใบวันนี้') + '</span>' + (l.old ? '<span class="warn">ค้างวันก่อน ' + l.old + '</span>' : '') + '</div>' +
        '<div class="sc-cells">' + l.all.slice().sort((a, b) => (a.id < b.id ? -1 : 1)).map((u) => '<i class="' + kind(u) + '" data-story="' + esc(u.id) + '" title="' + no(u) + ' ' + V.status(u)[1] + '"></i>').join('') + '</div>' + vans(l) + '</div>').join('') +
        (say ? '<p class="sc-say">' + say + '</p>' : '') + '<div class="sc-key"><span><i class="done"></i>ตรวจแล้ว</span><span><i class="open"></i>กำลังตรวจ</span><span><i></i>รอตรวจ</span><span><i class="hold"></i>พักไว้</span><span><i class="pull"></i>ต้องดึงออก</span><span><i class="off"></i>ยกเลิก / เลื่อน</span></div>');
    }
    /** รถบริษัทออกทีละคัน: คันไหนครบแล้วไปได้เลย · กดดูใบของคันนั้น */
    function vans(l) { const a = C.trucks(l); return a.length ? '<div class="sc-vans">' + a.map((t) => '<button type="button" class="chip" data-act="van" data-k="' + esc(t.truck) + '">' + esc(t.truck) + (t.left ? ' เหลือ <b>' + t.left + '</b>' : ' <b class="ok">ครบ</b>') + '</button>').join('') + '</div>' : ''; }
    function todo() {
      const c = C.chores(db(), A.today()), bars = A.y.st().bars.filter((b) => !b.sku && !b.skip), unk = bars.filter((b) => b.kind !== 'label'), nol = bars.filter((b) => b.kind === 'label'), ib = A.can ? A.y.st().inbox : [], n = ib.length + c.pull.length + c.chg.length + c.again.length + unk.length + nol.length + c.hold.length, id = (u) => ' data-id="' + esc(u.id) + '"';
      const lb = (u) => '<button type="button" class="sc-lk sc-code" data-story="' + esc(u.id) + '">' + no(u) + '</button>', short = (u) => u.items.filter((i) => C.rem(u, i.s)).map((i) => esc(V.nm(db(), i.s)) + ' ' + C.rem(u, i.s)).join(', ');
      const row = (t, a, b, r) => '<div class="sc-rw">' + t + a + '<span class="tx">' + b + '</span>' + (r ? '<span class="r">' + r + '</span>' : '') + '</div>';
      put('a-todo', '<h3>ต้องจัดการ <b>' + n + '</b></h3>' +
        ib.map((b) => row(tag('cu', 'ไฟล์ใหม่'), '<b>' + b.n + ' ใบ</b>', 'จาก ' + esc(b.who || '3PL') + ' ' + C.hm(b.at) + ' ยังไม่ได้รับเข้า', '<button type="button" class="btn sm pri" data-go="file">ไปรับ</button>')).join('') +
        c.pull.map((u) => row(tag('bad', 'ดึงกล่องออก'), lb(u), (u.st === 'post' ? 'เลื่อนส่ง' : 'ยกเลิก') + (u.at ? 'หลังตรวจแล้ว ' + C.hm(u.at) + ' ' + esc(u.sn) : 'ตอนหยิบของแล้ว'), A.can ? btn('pulled', 'ดึงแล้ว', id(u)) : '')).join('') +
        c.chg.map((u) => row(tag('bad', 'ของเปลี่ยน'), lb(u), 'ตรวจไปแล้วแต่ไฟล์ใหม่เป็น ' + names(u.chg), A.lead ? btn('reset', 'ตรวจใหม่', id(u)) + btn('keep', 'ใช้กล่องเดิม', id(u)) : '')).join('') +
        c.again.map((u) => row(tag('warn', 'ออเดอร์เดิม'), lb(u), 'ตรวจไปแล้วเมื่อ ' + C.dm(C.dayOf(u.at)) + ' แต่อยู่ในงานวันนี้อีก ถ้าเป็นกล่องเดิมปล่อยไว้ได้', A.lead ? btn('reset', 'ส่งใหม่ ให้ตรวจ', id(u)) : '')).join('') +
        unk.map((b) => row(tag('warn', 'ไม่รู้จัก'), code(b.code), 'ยิงมา ' + b.n + ' ครั้ง ' + esc(b.sn || ''), A.lead ? btn('match', 'จับคู่', ' data-code="' + esc(b.code) + '"', 'pri') + btn('skip', 'ไม่ใช่สินค้า', ' data-code="' + esc(b.code) + '"') : 'รอหัวหน้า')).join('') +
        nol.map((b) => row(tag('warn', 'ไม่อยู่ในไฟล์'), code(b.code), 'ยิงใบมา ' + b.n + ' ครั้ง ' + esc(b.sn || '') + ' โหลดไฟล์ล่าสุดหรือยัง', A.lead ? btn('skip', 'รับทราบ', ' data-code="' + esc(b.code) + '"') : '')).join('') +
        c.hold.map((u) => row(tag('warn', 'พักไว้'), lb(u), esc(u.why) + ' ขาด ' + short(u), '')).join('') + (n ? '' : '<p class="muted pad">ไม่มีเรื่องค้าง</p>'));
    }
    const CHIPS = { left: ['เหลือ', (u, d) => C.todo(u) && u.day === d], open: ['กำลังตรวจ', (u) => u.st === 'wait' && !!u.open], hold: ['พักไว้', (u) => u.st === 'hold'], done: ['ตรวจแล้ววันนี้', (u, d) => u.st === 'done' && C.dayOf(u.at) === d], off: ['ยกเลิก / เลื่อน', (u) => C.dead(u)], old: ['ค้างวันก่อน', (u, d) => C.todo(u) && u.day < d], next: ['วันถัดไป', (u, d) => C.todo(u) && u.day > d] };
    function rows() {
      const d = A.today(), s = C.up(q);
      if (s && db().L.some((u) => C.up(u.truck) === s)) return C.lanes(db(), ['รถบริษัท'], A.today())[0].all.filter((u) => C.up(u.truck) === s);      // รถ 1 ต้องไม่ปนรถ 10 และไม่ปนของเมื่อวาน
      if (s) return far || db().L.filter((u) => C.up(u.code).includes(s) || C.up(u.so).includes(s) || C.up(u.note).includes(s) || C.up(u.truck).includes(s) || u.items.some((i) => i.s.includes(s) || C.up(V.nm(db(), i.s)).includes(s)));
      return db().L.filter((u) => (!car || u.car === car) && CHIPS[chip][1](u, d)).sort((a, b) => (chip === 'done' ? C.ms(b.at) - C.ms(a.at) : a.id < b.id ? -1 : 1));
    }
    function table() {
      const d = A.today(), has = A.CARS.filter((c) => db().L.some((u) => u.car === c)); if (car && !has.includes(car)) car = '';
      const L = rows(), hit = L.slice(0, more);
      put('a-cars', has.length < 2 ? '' : [''].concat(has).map((c) => '<button type="button" class="chip' + (c === car && !q ? ' on' : '') + '" data-act="car" data-k="' + c + '" aria-pressed="' + (c === car && !q) + '">' + (c || 'ทุกขนส่ง') + '</button>').join(''));
      put('a-chips', Object.keys(CHIPS).map((k) => { const n = db().L.filter((u) => (!car || u.car === car) && CHIPS[k][1](u, d)).length; return n || k === 'left' || k === chip ? '<button type="button" class="chip' + (k === chip && !q ? ' on' : '') + '" data-act="chip" data-k="' + k + '" aria-pressed="' + (k === chip && !q) + '">' + CHIPS[k][0] + ' <b>' + n + '</b></button>' : ''; }).join(''));
      put('a-rows', hit.map((u) => { const s = V.status(u); return '<tr data-story="' + esc(u.id) + '" tabindex="0"><td>' + code(u.code) + (u.lab ? ' ' + tag('', esc(u.lab)) : '') + '<small>' + esc((u.truck || u.car) + (u.so !== u.code ? ' ' + u.so : '')) + '</small></td><td class="w">' + esc(u.car + (u.truck ? ' ' + u.truck : '')) + '</td><td class="so">' + esc(u.so) + '</td><td>' + names(u.items) + '</td><td>' + tag(s[0], s[1]) + (u.pull ? ' ' + tag('bad', 'ดึงกล่อง') : '') + '</td><td class="num w">' + (u.at ? C.hm(u.at) : '') + '</td><td class="w">' + esc(u.st === 'done' ? u.sn : u.open ? u.open_by : '') + '</td><td class="w">' + esc(u.carton) + '</td><td class="w">' + esc(u.why || u.note) + '</td></tr>'; }).join('') || '<tr><td colspan="9" class="muted">' + (q ? 'ไม่พบ ' + esc(q) + (far ? ' ในประวัติทั้งหมด' : ' กด Enter เพื่อหาในประวัติทั้งหมด') : 'ไม่มีใบในกลุ่มนี้') + '</td></tr>');
      $('a-more').hidden = L.length <= more; $('a-more').textContent = 'แสดงอีก ' + Math.min(150, L.length - more) + ' ใบ'; $('a-n').textContent = L.length + ' ใบ';
    }
    /* ข้อความจากแชท → ใบที่ตรง + ปุ่มบอกจำนวนที่จะโดน */
    function chat() {
      if (!A.lead) return; const t = $('a-chat').value, r = C.findAll(db(), C.codesIn(t)), act = { cancel: r.hit.filter((u) => u.st !== 'cancel'), post: r.hit.filter((u) => u.st !== 'cancel'), restore: r.hit.filter(C.dead) }, pull = r.hit.filter((u) => u.st === 'done' || C.have(u)).length;
      const b = (k, w) => '<button type="button" class="btn sm" data-act="chat" data-k="' + k + '"' + (act[k].length ? '' : ' disabled') + '>' + w + (act[k].length ? ' ' + act[k].length + ' ใบ' : '') + '</button>';
      put('a-chatr', (t.trim() ? '<p>' + (r.hit.length ? 'พบ <b>' + r.hit.length + ' ใบ</b> ' + r.hit.slice(0, 6).map(no).join(', ') + (r.hit.length > 6 ? ' …' : '') : 'ไม่พบใบที่ตรง') + (pull ? '<br><b class="bad">ตรวจไปแล้ว ' + pull + ' ใบ ต้องดึงกล่องออก</b>' : '') + (r.miss.length ? '<br><span class="muted">ไม่พบ ' + r.miss.slice(0, 8).map(esc).join(', ') + '</span>' : '') + '</p>' : '') + '<div class="sc-row">' + b('cancel', 'ยกเลิก') + b('post', 'เลื่อนส่ง') + b('restore', 'กลับมาส่ง') + '</div>');
    }

    /* ══ โหลดไฟล์ ══ */
    /* ด่านไฟล์ (scan-file.js) บอกจุดที่ข้อมูลไม่ครบและแก้ได้ตรงนั้น · ทุกครั้งที่แก้ ถามฐานใหม่ว่าโหลดแล้วจะเกิดอะไร */
    const known = () => { const k = {}; Object.keys(db().P).forEach((s) => { const n = db().P[s].n; if (n && n !== s) k[s] = n; }); return k; };
    const gate = G.ScanFile.create({ el: $('f-gate'), cars: A.CARS, today: A.today, known, esc, sizes: true, code: (v) => { const r = C.resolve(db(), G.ScanKey.fixTh(v)); return r.type === 'item' ? r.key : C.up(G.ScanKey.fixTh(v)); }, copy: (m) => A.copy(m, 'คัดลอกแล้ว วางในแชทได้เลย'), change: () => ask() });
    const wrong = (e) => { file = null; $('f-out').innerHTML = '<div class="sc-strip bad"><span>' + esc(e.message || 'อ่านไฟล์ไม่ได้') + '</span></div>'; };
    async function take(get, name) { $('f-out').innerHTML = ''; file = null; try { await gate.take(get, name); await ask(); } catch (e) { wrong(e); } }
    async function ask() {
      const r = gate.r(), me = ++turn, b = $('f-out').querySelector('[data-act=fgo]'); if (b) b.disabled = true;
      if (!r.labels.length) { file = { r, sum: null }; drawFile(); return; }
      const w = gate.wait(), box = gate.box(), p = { id: box ? box.id : C.uid(), name: (gate.name() + (box ? ' (3PL)' : '')).slice(0, 90) + (w ? ' · ยังไม่โหลด ' + w + ' ใบ' : ''), labels: G.ScanRead.fit(r.labels, db().L), names: gate.names() };
      try { const z = await A.y.run((api, rev) => api.load(Object.assign({ dry: true }, p), rev)); if (me === turn) { file = { r, p, sum: z.sum }; drawFile(); } } catch (e) { if (me === turn) wrong(e); }
    }
    function drawFile() {
      const f = file, r = f.r, s = f.sum || {}, k = (x) => (s[x] || []).map(C.say), today = A.today(), days = Object.keys(r.days).sort(), w = gate.wait();
      const box = (key, t, c, note) => { const a = k(key); return a.length ? '<details class="sc-fd ' + c + '"><summary><b>' + a.length + '</b> ' + t + (note ? '<small>' + note + '</small>' : '') + '</summary><p class="sc-code">' + a.slice(0, 300).map(esc).join(' &nbsp; ') + (a.length > 300 ? ' …' : '') + '</p><button type="button" class="btn sm" data-act="fcopy" data-t="' + esc(a.join('\n')) + '">คัดลอกเลข</button></details>' : ''; };
      const n = ['add', 'can', 'post', 'back', 'chg', 'late'].reduce((a, x) => a + k(x).length, 0), N = r.labels.length;
      $('f-out').innerHTML = '<div class="pan"><h3>ถ้าโหลดตอนนี้ <span>' + (N ? N + ' ใบ ส่ง ' + days.map((d) => C.dm(d) + (d === today ? '' : ' <b class="warn">(ไม่ใช่วันนี้)</b>') + ' ' + r.days[d] + ' ใบ').join(', ') : 'ยังไม่มีใบที่ข้อมูลครบ') + '</span></h3>' + (f.sum ? '<div class="sc-fds">' +
        box('pull', 'ใบที่ตรวจแล้วแต่ถูกยกเลิก / เลื่อน', 'bad', 'ต้องดึงกล่องออก') + box('late', 'ใบที่ตรวจแล้วแต่ของเปลี่ยน', 'bad', 'ขึ้นในเรื่องต้องจัดการ') +
        box('add', 'ใบใหม่', 'ok') + box('can', 'ยกเลิก', 'warn') + box('post', 'เลื่อนส่ง', 'warn') + box('chg', 'ของในใบเปลี่ยน', 'warn', 'ใบที่ยิงค้างอยู่ต้องยิงใหม่') + box('back', 'กลับมาส่ง', 'ok') + box('hand', 'เรายกเลิก / เลื่อนเองไว้', '', 'ไฟล์ยังมีอยู่ แต่คงตามที่เราสั่ง') +
        box('gone', 'ไม่อยู่ในไฟล์นี้', '', 'เก็บไว้เหมือนเดิม ไม่ลบ') + box('bad', 'ใบที่ระบบไม่รับ', 'bad') + (s.same ? '<div class="sc-fd"><span><b>' + s.same + '</b> เหมือนเดิม</span></div>' : '') + '</div>' : '') +
        (r.drop.length ? '<p class="muted pad">ไม่เก็บคอลัมน์: ' + r.drop.map(esc).join(', ') + '</p>' : '') +
        '<div class="sc-row pad">' + (N ? '<button type="button" class="btn pri big" data-act="fgo">' + (n ? 'ยืนยันโหลด ' + N + ' ใบ' : 'ไม่มีอะไรเปลี่ยน โหลดซ้ำ') + '</button>' : '') + '<button type="button" class="btn big" data-act="fno">ไม่เอา</button>' + (w ? '<span class="bad">อีก ' + w + ' ใบยังไม่ครบ ไม่ถูกโหลด</span>' : '') + '</div></div>';
    }
    async function go(b) {
      if (!file || !file.p) return; b.disabled = true; const r = await A.run((api, rev) => api.load(file.p, rev)); if (!r) { b.disabled = false; return; }
      const s = r.sum, w = gate.wait(); file = null; if (!w) gate.clear();
      $('f-out').innerHTML = '<div class="sc-strip ' + (w ? 'warn' : 'ok') + '"><span>โหลดแล้ว ใบใหม่ ' + s.add.length + ' ยกเลิก ' + s.can.length + ' เลื่อน ' + s.post.length + ' เปลี่ยน ' + (s.chg.length + s.late.length) + (w ? '<small>เหลือ ' + w + ' ใบที่ยังไม่ครบ ได้คำตอบแล้วใส่ข้างบนแล้วโหลดต่อได้เลย</small>' : '') + '</span><button type="button" class="btn sm" data-go="all">ดูภาพรวม</button></div>'; drawLast();
    }
    /* ไฟล์ที่ 3PL อัปผ่านลิงก์: ดูก่อนเหมือนไฟล์ปกติ กดยืนยันถึงเข้า (ใช้ id เดียวกัน ฐานถึงรู้ว่ารับแล้ว) */
    function drawBox() {
      const l = A.y.st().inbox; put('f-box', l.length ? '<h3>3PL ส่งมา ยังไม่ได้รับ <b>' + l.length + '</b>' + (l.length > 1 ? ' <span>รับจากบนลงล่าง ตามลำดับที่ส่ง</span>' : '') + '</h3>' + l.map((b) => '<div class="sc-rw"><span class="num">' + (C.dayOf(b.at) === A.today() ? '' : C.dm(C.dayOf(b.at)) + ' ') + C.hm(b.at) + '</span><span class="tx"><b>' + b.n + ' ใบ</b> ' + esc(b.name) + (b.who ? ' · ' + esc(b.who) : '') + (b.old ? ' <b class="warn">ส่งก่อนไฟล์ที่รับล่าสุด</b>' : '') + '</span><span class="r">' + btn('fbox', 'เปิดดูแล้วรับ', ' data-id="' + esc(b.id) + '"', 'pri') + (A.lead ? btn('fdrop', 'ลบทิ้ง', ' data-id="' + esc(b.id) + '"') : '') + '</span></div>').join('') : '');
    }
    async function openBox(b) { b.disabled = true; $('f-out').innerHTML = ''; file = null; try { gate.show(await A.api.inbox(b.dataset.id)); await ask(); $('f-gate').scrollIntoView({ block: 'start' }); } catch (e) { wrong(e); } b.disabled = false; }

    /* ลิงก์ให้ 3PL — รหัสเต็มอยู่ในลิงก์เท่านั้น ฐานเก็บค่าแฮช · เครื่องที่สร้างจำไว้ให้คัดลอกซ้ำได้ */
    const LINK = 'wms:team:' + (A.demo ? 'demo:' : '') + 'scan:link', mem = (v) => { try { if (v === undefined) return JSON.parse(G.localStorage.getItem(LINK) || 'null'); if (v) G.localStorage.setItem(LINK, JSON.stringify(v)); else G.localStorage.removeItem(LINK); } catch (e) { /* จำไม่ได้ก็คัดลอกได้ตอนสร้าง */ } return null; };
    const url = (k) => new G.URL('send.html' + (A.demo ? '?team=demo' : ''), G.location.href.split(/[?#]/)[0]).href + '#k=' + k;
    async function drawLink(get) {
      if (!A.head) return; $('s-link').hidden = false;
      if (get || !link) { link = link || {}; try { link = await A.api.link(); } catch (e) { link = { err: /PGRST20|42883/.test(e.code || '') ? 'ฐานข้อมูลยังไม่ได้เปิดใช้ส่วนนี้' : e.message }; } }
      const m = mem(), same = m && link.at && Math.abs(Date.parse(m.at) - Date.parse(link.at)) < 1000;
      put('s-link', '<h3>ลิงก์ให้ 3PL อัปไฟล์เอง <span>' + (link.err ? '' : link.at ? 'เปิดอยู่ ตั้งแต่ ' + C.dm(C.dayOf(link.at)) + ' ' + C.hm(link.at) + (link.used ? ' · ส่งล่าสุด ' + C.dm(C.dayOf(link.used)) + ' ' + C.hm(link.used) : ' · ยังไม่มีใครส่ง') : 'ยังไม่เปิด') + '</span></h3><div class="pad">' + (link.err ? '<p class="warn">' + esc(link.err) + '</p>' : '<p class="muted">ข้อมูลไม่ครบ ส่งไม่ได้ ต้องแก้ก่อน · ส่งแล้วยังไม่เข้าระบบ จนกว่าทีมเรากดรับ · ไม่มีลิงก์ก็โหลดไฟล์เองได้เหมือนเดิม</p>' +
        (same ? '<input class="inp sc-code" readonly value="' + esc(url(m.k)) + '" aria-label="ลิงก์ให้ 3PL">' : link.at ? '<p>ลิงก์เต็มอยู่ในเครื่องที่สร้าง ถ้าหาไม่เจอให้สร้างใหม่ ลิงก์เดิมจะใช้ไม่ได้</p>' : '') +
        '<div class="sc-row">' + (same ? btn('lcopy', 'คัดลอกลิงก์', '', 'pri') : '') + btn('lnew', link.at ? 'สร้างลิงก์ใหม่' : 'เปิดลิงก์', '', link.at ? '' : 'pri') + (link.at ? btn('loff', 'ปิดลิงก์') : '') + '</div>') + '</div>');
    }
    async function setLink(k) { try { link = await A.api.link(k); mem(k ? { k, at: link.at } : null); await drawLink(); if (k) A.copy(url(k), 'เปิดลิงก์แล้ว คัดลอกให้แล้ว วางส่งได้เลย'); else A.toast('ปิดลิงก์แล้ว'); } catch (e) { A.toast(e.message, true); } }
    const secret = () => Array.from(G.crypto.getRandomValues(new Uint8Array(24)), (x) => (x % 36).toString(36)).join('') + C.uid().slice(0, 8);
    function drawLast() { const f = A.y.st().files; put('f-last', f.length ? '<h3>โหลดล่าสุด</h3>' + f.map((x) => '<div class="sc-rw"><span class="num">' + C.dm(C.dayOf(x.at)) + ' ' + C.hm(x.at) + '</span><span class="tx">' + esc(x.name) + '</span><span class="r muted">' + esc(x.by) + '</span></div>').join('') : ''); }

    /* ══ ตั้งค่า ══ */
    function setup() {
      const bad = A.y.st().bad, snd = G.ScanSnd.get(), c = A.cam.st(), conf = A.y.st().conf, opt = (l, v, f) => l.map((x) => '<option value="' + esc(x) + '"' + (String(x) === String(v) ? ' selected' : '') + '>' + f(x) + '</option>').join(''), z = G.ScanCam.room(c.conf.h, 100, c.conf.keep), chk = (id, on, t, s) => '<label class="sc-ck"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '><span>' + t + (s ? '<small>' + s + '</small>' : '') + '</span></label>';
      put('s-me', '<h3>เครื่องนี้</h3><div class="pad"><div class="sc-row"><span>ชื่อเครื่อง <b>' + esc(A.st.name) + '</b></span>' + btn('stn', 'เปลี่ยน') + '</div>' + chk('s-snd', snd.snd, 'เสียงตอนยิงถูก', 'เสียงเตือนตอนผิดดังเสมอ') + chk('s-vox', snd.vox, 'เสียงพูด', G.ScanSnd.voice() ? '' : 'เครื่องนี้ยังไม่มีเสียงภาษาไทย') + '<div class="sc-row">' + btn('try', 'ลองเสียงเตือน') + '</div>' + (bad ? '<p class="warn">ส่งไม่ขึ้น ' + bad + ' รายการ เก็บไว้ในเครื่อง ' + btn('bads', 'คัดลอกส่งคนดูแลระบบ') + '</p>' : '') + '</div>');
      put('s-cam', '<h3>วิดีโอโต๊ะแพ็ก</h3><div class="pad">' + chk('s-con', c.conf.on, 'อัดวิดีโอที่เครื่องนี้', 'อัดเองทีละใบ ไม่อัดเสียง เก็บในคอมเครื่องนี้เท่านั้น') + (!c.conf.on ? '' :
        (c.src === 'real' && c.devs.length > 1 ? '<label class="sc-f">กล้อง<select class="inp" id="s-dev">' + c.devs.map((d, i) => '<option value="' + esc(d.deviceId) + '"' + (d.deviceId === c.conf.dev ? ' selected' : '') + '>' + esc(d.label || 'กล้อง ' + (i + 1)) + '</option>').join('') + '</select></label>' : '') +
        '<label class="sc-f">ความชัด<select class="inp" id="s-h">' + opt([720, 1080], c.conf.h, (x) => (x === 720 ? '720p ประหยัดที่' : '1080p ตัวหนังสือเล็กชัดกว่า')) + '</select></label><label class="sc-f">เก็บกี่วัน<select class="inp" id="s-keep">' + opt([30, 45, 60, 90, 120], c.conf.keep, (x) => x + ' วัน แล้วลบเอง') + '</select></label>' +
        '<div class="sc-row"><span>เก็บที่ <b>' + (c.dir ? esc(c.dir) : 'ยังไม่ได้เลือก') + '</b></span>' + btn('dir', c.dir ? 'เปลี่ยน' : 'เลือกโฟลเดอร์', '', c.dir ? '' : 'pri') + '</div>' + (c.warn ? '<p class="bad">' + esc(c.warn) + '</p>' : '<p class="ok">พร้อมอัด</p>') +
        '<p class="muted">วันละ 100 ใบ ใช้ที่ราว ' + z.day.toFixed(1) + ' GB ครบ ' + c.conf.keep + ' วันต้องมีที่ว่าง ' + Math.ceil(z.all) + ' GB · ลบเฉพาะไฟล์วิดีโอที่หน้านี้สร้าง · ตั้งกล้องเหนือโต๊ะ ส่องลงกล่อง ไม่ต้องเห็นหน้าคน</p>') + '</div>');
      const maps = A.y.st().bars.filter((b) => b.sku); $('s-head').hidden = !A.head; $('s-maps').hidden = !A.lead;
      if (A.head && !form) { form = true; $('s-form').innerHTML = A.CARS.map((x) => '<label class="sc-f">' + (x === 'รถบริษัท' ? 'รถบริษัทออก' : 'รถ ' + x + ' มา') + 'กี่โมง<input class="inp" type="time" data-car="' + x + '" value="' + esc((conf.trucks || {})[x] || '') + '"></label>').join('') + '<label class="sc-f">ขนาดกล่อง<input class="inp" id="s-cart" value="' + esc((conf.cartons || ['S', 'M', 'L']).join(' ')) + '" autocomplete="off"></label><label class="sc-f">เก็บประวัติในระบบ<select class="inp" id="s-days">' + opt([30, 60, 90, 120, 180], conf.keep || 90, (x) => x + ' วัน') + '</select></label><div class="sc-row"><button class="btn pri">บันทึก</button></div>'; }
      put('s-maps', '<h3>บาร์โค้ดที่จับคู่แล้ว <b>' + maps.length + '</b></h3>' + (maps.map((b) => '<div class="sc-rw">' + code(b.code) + '<span class="tx">' + esc(V.nm(db(), b.sku)) + '</span><span class="r">' + btn('unmatch', 'เลิกจับคู่', ' data-code="' + esc(b.code) + '"') + '</span></div>').join('') || '<p class="muted pad">ยังไม่มี ปกติบาร์โค้ดบนสินค้า = รหัสสินค้า ไม่ต้องจับคู่</p>'));
    }

    /* ══ จับคู่บาร์โค้ด ══ */
    function match(c) {
      const b = A.y.st().bars.find((x) => x.code === c), u = (b && b.label && C.byId(db(), b.label)) || C.cur(db(), A.st), first = u ? u.items.map((i) => i.s) : [];
      const list = (s) => { s = C.up(s); const a = Object.keys(db().P).filter((k) => !s || k.includes(s) || C.up(db().P[k].n).includes(s)).sort((x, y) => first.includes(y) - first.includes(x) || (db().P[x].n < db().P[y].n ? -1 : 1)); return a.slice(0, 40).map((k) => '<button type="button" class="sc-it" data-act="domatch" data-code="' + esc(c) + '" data-k="' + esc(k) + '"><span class="sc-gl">' + V.glyph(db(), k) + '</span><span>' + esc(V.nm(db(), k)) + '<small class="sc-code">' + esc(k) + '</small></span>' + (first.includes(k) ? tag('cu', 'อยู่ในใบที่ยิงเจอ') : '') + '</button>').join('') || '<p class="muted">ไม่พบสินค้านี้ในไฟล์ที่เคยโหลด</p>'; };
      A.dlg('บาร์โค้ด ' + code(c) + ' คือสินค้าตัวไหน', '<input class="inp" id="m-q" type="search" data-typed autocomplete="off" placeholder="ชื่อหรือรหัสสินค้า" aria-label="ค้นหาสินค้า"><div class="sc-list" id="m-list">' + list('') + '</div>', true);
      $('m-q').oninput = () => { $('m-list').innerHTML = list($('m-q').value); };
    }

    /* ══ ประวัติใบ + วิดีโอ ══ */
    function closed() { looking = false; urls.forEach((u) => URL.revokeObjectURL(u)); urls = []; sid = ''; }
    async function story(id) {
      closed(); sid = id; const loc = C.byId(db(), id); A.dlg(code(loc ? loc.code : id), '<p class="muted">กำลังเปิด…</p>', true);
      let r, off = false; try { r = await A.api.story(id); } catch (e) { off = true; r = { label: loc, ev: db().ev.filter((e) => e.l === id) }; }
      if (sid !== id) return; const u = loc || (r.label && C.mk(r.label)); if (!u) { A.dlg('ไม่พบใบนี้', '<p>เช็กเลขอีกครั้ง หรือใบนี้ยังไม่อยู่ในไฟล์ที่โหลด</p>'); return; }
      const have = new Set(r.ev.map((e) => e.id)), ev = r.ev.concat(db().ev.filter((e) => e.l === id && !have.has(e.id))).sort((a, b) => C.ms(a.t) - C.ms(b.t)), clips = ev.filter((e) => e.k === 'clip' && e.x && e.x.f), seen = [];
      const show = []; for (const e of clips) { if (seen.includes(e.x.f)) continue; seen.push(e.x.f); const url = await A.cam.file(e.x); if (url) urls.push(url); show.push({ x: e.x, sn: e.sn, st: e.st, url }); } A.cam.mem(id).forEach((c) => show.push({ x: c, sn: A.st.name, st: A.st.id, url: c.url, mem: true }));
      if (sid !== id) { return; }
      const at = (c, e) => (C.ms(e.t) - c.x.b) / 1000, mm = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'), what = (e) => (V.EV[e.k] || e.k) + (e.s && e.k !== 'nolabel' ? ' ' + esc(e.k === 'unknown' ? e.s : V.nm(db(), e.s)) : '');
      const vid = show.map((c) => c.url ? '<div class="sc-clip"><video controls playsinline preload="metadata" src="' + c.url + '"></video><div class="mk">' + ev.filter((e) => e.st === c.st && !['clip', 'close'].includes(e.k) && at(c, e) >= -3 && at(c, e) <= c.x.s + 1).map((e) => '<button type="button" class="' + (C.BAD.includes(e.k) ? 'bad' : e.k === 'done' ? 'ok' : '') + '" data-act="seek" data-t="' + Math.max(0, at(c, e) - 1).toFixed(1) + '"><time>' + mm(Math.max(0, at(c, e))) + '</time>' + what(e) + '</button>').join('') + '</div><p class="muted">' + code(c.x.f) + ' ' + mm(c.x.s) + ' นาที ' + (c.mem ? '<b class="bad">ยังไม่ได้ลงโฟลเดอร์</b>' : '') + ' <a class="sc-lk" href="' + c.url + '" download="' + esc(c.x.f) + '">บันทึกไฟล์</a></p></div>' :
        '<div class="sc-strip"><span>วิดีโอ ' + mm(c.x.s) + ' นาที อยู่ที่คอม <b>' + esc(c.sn) + '</b><small class="sc-code">' + esc(c.x.d + ' / ' + c.x.f) + '</small></span></div>').join('');
      const line = []; ev.forEach((e) => { const l = line[line.length - 1]; if (e.k === 'clip' || e.k === 'close') return; if (e.k === 'ok' && !e.no && l && l.k === 'ok' && !l.no && l.s === e.s && l.st === e.st) { l.n = (l.n || 1) + (e.n || 1); return; } line.push(Object.assign({}, e)); });
      const s = V.status(u), did = ' data-id="' + esc(id) + '"', known = !!loc;
      A.dlg(code(u.code) + ' ' + tag(s[0], s[1]), vid + '<p>' + esc([u.car, u.truck, u.so, u.lab].filter(Boolean).join(' ')) + ' · ' + names(u.items) + (u.carton ? ' · กล่อง ' + esc(u.carton) : '') + (u.note ? '<br>' + esc(u.note) : '') + '</p>' + (off ? '<p class="sc-warn">เน็ตหลุด เห็นเฉพาะที่เครื่องนี้ทำ</p>' : '') +
        (line.length ? '<ul class="sc-tl">' + line.map((e) => { const x = e.x || {}; return '<li class="' + (e.no ? 'no' : '') + '"><time>' + (C.dayOf(e.t) === A.today() ? '' : C.dm(C.dayOf(e.t)) + ' ') + C.hm(e.t) + '</time><span class="sn">' + esc(e.sn || (x.src === 'file' ? 'จากไฟล์' : '')) + '</span><span class="' + (C.BAD.includes(e.k) ? 'bad' : e.k === 'done' && !e.no ? 'ok' : '') + '">' + what(e) + (e.n > 1 ? ' ' + e.n + ' ชิ้น' : '') + (x.want ? ' ต้อง ' + esc(V.nm(db(), x.want)) : '') + (x.c ? ' ' + esc(x.c) : '') + (x.why ? ' ' + esc(x.why) : '') + (x.to ? ' ไป ' + C.dm(x.to) : '') + (x.typed ? ' (พิมพ์เลข)' : '') + (e.no ? ' ไม่นับ: ' + (V.NO[e.no] || e.no) : '') + '</span></li>'; }).join('') + '</ul>' : off ? '' : '<p class="muted">ยังไม่มีการยิง</p>') +
        (A.lead && known ? '<div class="sc-row">' + (C.dead(u) ? btn('restore', 'กลับมาส่ง', did) : btn('cancel', 'ยกเลิก', did) + btn('post', 'เลื่อนส่ง', did)) + (C.dead(u) || (!u.at && !C.have(u)) ? '' : btn('reset', 'ให้ตรวจใหม่', did)) + '</div>' : '') +
        (A.lead && (u.so || u.code) ? '<div class="sc-row"><a class="btn sm" href="../shiftlog/' + (A.demo ? '?team=demo' : '') + '#err=' + encodeURIComponent(u.so || u.code) + '">ลูกค้าได้ของผิด จดลงสมุดกะ</a></div>' : ''), true);
      /* คลิปสดบางเบราว์เซอร์ไม่มีความยาวในไฟล์ ต้องวิ่งไปท้ายก่อน 1 ครั้งถึงเลื่อนได้ */
      $('sc-dlg').querySelectorAll('video').forEach((v) => v.addEventListener('loadedmetadata', () => { if (isFinite(v.duration)) return; const f = () => { if (isFinite(v.duration)) { v.removeEventListener('durationchange', f); v.currentTime = 0; } }; v.addEventListener('durationchange', f); v.currentTime = 1e7; }, { once: true }));
    }

    const lead = (k) => (b) => A.sure(b, () => { A.emit(k, b.dataset.id); if ($('sc-dlg').open) story(b.dataset.id); });
    const ACT = {
      van: (b) => { q = b.dataset.k; far = null; more = 150; $('a-q').value = q; table(); $('a-find').scrollIntoView({ block: 'start', behavior: 'smooth' }); },
      chip: (b) => { chip = b.dataset.k; q = ''; far = null; more = 150; $('a-q').value = ''; table(); }, car: (b) => { car = b.dataset.k; q = ''; far = null; more = 150; $('a-q').value = ''; table(); }, more: () => { more += 150; table(); },
      acopy: () => A.copy(rows().map((u) => [u.code + (u.lab ? ' ' + u.lab : ''), u.car + (u.truck ? ' ' + u.truck : ''), u.so, u.items.map((i) => i.s + '×' + i.q).join(' '), V.status(u)[1], u.at ? C.hm(u.at) : '', u.sn, u.carton, u.why || u.note].join('\t')).join('\n'), 'คัดลอกแล้ว วางใน Excel ได้เลย'),
      pulled: (b) => { A.emit('pulled', b.dataset.id); A.toast('จดแล้ว'); }, reset: lead('reset'), keep: lead('keep'), cancel: lead('set-cancel'), restore: lead('restore'),
      post: (b) => { const id = b.dataset.id, u = C.byId(db(), id); A.dlg('เลื่อนส่ง ' + code(u ? u.code : id), '<form id="p-form" data-id="' + esc(id) + '"><label class="sc-f">ส่งวันไหน<input class="inp" type="date" id="p-to" data-typed min="' + A.today() + '"></label><p class="muted">ยังไม่รู้วัน เว้นว่างได้ · ถึงวันแล้วใบกลับมาตรวจได้เอง</p><div class="sc-row"><button class="btn pri">เลื่อนส่ง</button></div></form>'); },
      match: (b) => match(b.dataset.code), skip: (b) => A.run((api, rev) => api.match(b.dataset.code, '', rev), 'เก็บแล้ว'), unmatch: (b) => A.sure(b, () => A.run((api, rev) => api.match(b.dataset.code, '', rev), 'เลิกจับคู่แล้ว')),
      domatch: async (b) => { b.disabled = true; if (await A.run((api, rev) => api.match(b.dataset.code, b.dataset.k, rev), 'จับคู่แล้ว ยิงใหม่ได้เลย')) A.close(); else b.disabled = false; },
      chat: (b) => { const k = b.dataset.k, L = C.codesIn($('a-chat').value); if (k === 'post') { const h = C.findAll(db(), L).hit.length; A.dlg('เลื่อนส่ง ' + h + ' ใบ', '<form id="c-form"><label class="sc-f">ส่งวันไหน<input class="inp" type="date" id="c-to" data-typed min="' + A.today() + '"></label><p class="muted">ยังไม่รู้วัน เว้นว่างได้</p><div class="sc-row"><button class="btn pri">เลื่อนส่ง ' + h + ' ใบ</button></div></form>'); return; } A.sure(b, () => { if (k === 'restore') C.findAll(db(), L).hit.filter(C.dead).forEach((u) => C.emit(db(), A.st, A.now(), 'restore', u.id)); else C.change(db(), A.st, L, k, '', A.now()); chatDone(); }); },
      seek: (b) => { const v = b.closest('.sc-clip').querySelector('video'); v.currentTime = +b.dataset.t; v.play().catch(() => {}); },
      fgo: go, fno: () => { file = null; turn++; gate.clear(); $('f-out').innerHTML = ''; }, ftem: () => take(async () => [G.ScanDemo.tem(A.today())], 'tem-ตัวอย่าง.xlsx'), fvan: () => take(async () => [G.ScanDemo.van(A.today())], 'รถบริษัท-ตัวอย่าง.xlsx'), fbox: openBox, fdrop: (b) => A.sure(b, async () => { try { await A.api.inbox(b.dataset.id, true); await A.y.pull(); A.toast('ลบแล้ว'); } catch (e) { A.toast(e.message, true); } }), fcopy: (b) => A.copy(b.dataset.t),
      lcopy: () => A.copy(url(mem().k), 'คัดลอกลิงก์แล้ว'), lnew: (b) => (link.at ? A.sure(b, () => setLink(secret())) : setLink(secret())), loff: (b) => A.sure(b, () => setLink('')), fdemo: () => take(async () => [G.ScanDemo.sheet(db().L, A.today(), C.dayOf(A.now() + 2 * 864e5))], 'ออเดอร์-รอบสอง.xlsx'),
      try: () => { G.ScanSnd.play('bad'); G.ScanSnd.say('ผิดไซซ์'); }, dir: () => A.cam.pick(), bads: async () => A.copy(JSON.stringify(await A.box.bads())),
    };
    function chatDone() { $('a-chat').value = ''; chat(); A.toast('จดแล้ว ส่งถึงทุกเครื่องเอง'); A.paint(); }
    function submit(f) {
      if (f.id === 'p-form') { const id = f.dataset.id, to = $('p-to').value; A.emit('set-post', id, to ? { x: { to } } : {}); story(id); }
      else if (f.id === 'c-form') { C.change(db(), A.st, C.codesIn($('a-chat').value), 'post', $('c-to').value, A.now()); A.close(); chatDone(); }
      else if (f.id === 'a-find') find();
      else if (f.id === 's-form') { const t = {}; f.querySelectorAll('[data-car]').forEach((i) => { if (i.value) t[i.dataset.car] = i.value; }); const c = C.up($('s-cart').value).split(/[\s,]+/).filter(Boolean); if (c.some((x) => !/^[A-Z0-9]{1,6}$/.test(x)) || c.length > 8) { G.fieldErr('#s-cart', 'ใช้ตัวอังกฤษหรือเลข คั่นด้วยเว้นวรรค ไม่เกิน 8 ขนาด'); return; } A.run((api, rev) => api.conf({ trucks: t, cartons: c, keep: +$('s-days').value }, rev), 'บันทึกแล้ว'); }
    }
    /** Enter: ตรงทั้งเลข = เปิดใบเลย · ไม่เจอในเครื่อง = หาในประวัติทั้งหมด */
    async function find() {
      q = $('a-q').value.trim(); far = null; $('a-q').select(); if (!q) { table(); return; } const hit = C.findAll(db(), [G.ScanKey.fixTh(q)]).hit; if (hit.length === 1) { story(hit[0].id); looking = true; return; }
      if (!hit.length && !rows().length) { try { far = (await A.api.find(G.ScanKey.fixTh(q))).map(C.mk); if (far.length === 1) { story(far[0].id); looking = true; } } catch (e) { A.toast(e.message, true); } } table();
    }

    $('a-q').addEventListener('input', () => { q = $('a-q').value.trim(); far = null; more = 150; table(); });
    $('a-chat').addEventListener('input', chat);
    $('a-rows').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset.story) story(e.target.dataset.story); });
    $('f-in').addEventListener('change', () => { const f = $('f-in').files[0]; $('f-in').value = ''; if (f) take(() => G.ScanFile.grids(f), f.name); });
    ['dragover', 'dragleave', 'drop'].forEach((k) => $('f-drop').addEventListener(k, (e) => { e.preventDefault(); $('f-drop').classList.toggle('ov', k === 'dragover'); if (k === 'drop' && e.dataTransfer.files[0]) { const f = e.dataTransfer.files[0]; take(() => G.ScanFile.grids(f), f.name); } }));
    D.addEventListener('paste', (e) => { if (A.view !== 'file') return; const c = e.clipboardData, f = c && c.files && c.files[0], t = c && c.getData('text/plain'); if (f && /\.(xlsx?|csv)$/i.test(f.name)) take(() => G.ScanFile.grids(f), f.name); else if (t && t.includes('\t')) { e.preventDefault(); take(async () => [G.ScanRead.paste(t)], 'วางจาก Excel'); } });
    D.addEventListener('change', (e) => { const i = e.target.id, v = e.target.value, on = e.target.checked; if (i === 's-snd') G.ScanSnd.set({ snd: on }); else if (i === 's-vox') G.ScanSnd.set({ vox: on }); else if (i === 's-h') A.cam.set({ h: +v }); else if (i === 's-dev') A.cam.set({ dev: v }); else if (i === 's-keep') A.cam.set({ keep: +v }); else if (i === 's-con') { A.cam.set({ on }); if (on) A.cam.start(A.demo ? 'demo' : 'real'); } });

    /** กำลังไล่หาใบอยู่ (เปิดจากช่องหาใบ) — ยิงใบถัดไปได้เลย ไม่ต้องปิดก่อน */
    function look(code) { if (!looking) return false; $('a-q').value = code; looking = false; find().then(() => { if (!looking) A.close(); }); return true; }

    /** เปิดมาจากแท็บส่งผิดในสมุดกะ (#find=เลขออเดอร์) */
    const seek = (code) => { $('a-q').value = code; looking = false; find().then(() => { if (!looking) $('a-find').scrollIntoView({ block: 'start' }); }); };      // หลายกล่อง = พาไปที่รายการ

    return { match, story, closed, submit, look, seek,
      act: (k, b) => { if (ACT[k]) ACT[k](b); },
      paint: (v) => { if (v === 'all') { sum(); todo(); table(); $('a-chatp').hidden = !A.lead; if (!$('a-chatr').innerHTML) chat(); } else if (v === 'file') { drawBox(); drawLast(); $('f-demo').hidden = $('f-tem').hidden = $('f-van').hidden = !A.demo; } else if (v === 'set') { setup(); if (link) drawLink(); else drawLink(true); } } };
  }
  G.ScanHead = { create };
})(window);
