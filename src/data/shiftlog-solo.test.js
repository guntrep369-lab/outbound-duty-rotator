/**
 * สมุดกะของพนักงานที่ผูกชื่อแล้ว — ไม่ซ้ำกับหน้าวันนี้: ปิดกะ / OT / ยอดออเดอร์ของตัวเองลงที่หน้าวันนี้ที่เดียว
 * หัวหน้า / บัญชีที่ยังไม่ผูกชื่อ / วันที่ไม่มีกะ = แบบเดิม · รันฟังก์ชันจริงจาก shiftlog/index.html · ข้อมูลสมมติทั้งหมด
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (f) => fs.readFileSync(path.resolve(__dirname, '../../public', f), 'utf8').replace(/\r\n/g, '\n');
const html = read('team/shiftlog/index.html'), home = read('team/index.html');
const fn = (n) => { const a = html.indexOf('function ' + n + '('); return html.slice(a, html.indexOf('\n}\n', a) + 2); };
const one = (n) => { const a = html.indexOf('function ' + n + '('); return html.slice(a, html.indexOf('\n', a)); };

const CHAI = 'สมชาย ทดสอบ', D = '2026-12-23';
const LATE = [{ from: '2026-12-13', shifts: { morning: { name: 'กะเช้า', start: '07:00', end: '16:00' }, evening: { name: 'กะสาย', start: '10:00', end: '19:00' } } }];
const roster = (more) => ({ shiftDefs: LATE, periods: [{ id: 'p', start: '2026-12-13', groupA: 'morning' }], holidays: [], overrides: {},
  employees: [{ name: CHAI, nick: 'ชาย', group: 'A', dayOff: 0 }, { name: 'ชูใจ ทดสอบ', nick: 'ใจ', group: 'B', dayOff: 0 }],
  outsource: [{ name: 'โอเอส หนึ่ง', nick: 'หนึ่ง', group: 'A', dayOff: 0 }], shiftLog: {}, ot: {}, osExtra: {}, ...more });

/** หน้าสมุดกะย่อส่วน — ฟังก์ชันจริง + กล่องจำลอง */
function page(o) {
  const now = o.now, win = {}, box = {};
  class FakeDate extends Date { constructor(...a) { if (a.length) super(...a); else super(now.getTime()); } static now() { return now.getTime(); } }
  for (const f of ['wms-shifts.js', 'team/roster/roster-people.js', 'team/roster/roster-calc.js', 'team/shiftlog/shiftlog.js', 'team/team-today.js', 'team/team-home.js'])
    new Function('window', 'Date', read(f))(win, FakeDate);
  win.TeamGate = { role: () => o.role, emp: () => o.emp || '', name: () => 'ชาย', q: () => '?team=demo' };
  const el = (id) => (box[id] = box[id] || { innerHTML: '', className: '', contains: () => false });
  const src = ['isStaff', 'solo', 'homeUrl', 'otReady', 'otOsSum', 'otHOf', 'pad2', 'hhmm', 'otPeople_'].filter((n) => n !== 'otPeople_').map(one).join('\n') +
    ['soloDay', 'ssIds', 'ssBack', 'otMe', 'csSlots', 'csTarget', 'soloTarget', 'renderClose', 'renderWho'].map(fn).join('\n');
  const api = new Function('window', 'data', 'el', 'Date', `var TeamGate=window.TeamGate,TeamHome=window.TeamHome,WmsShifts=window.WmsShifts,RosterCalc=window.RosterCalc,L=window.ShiftLog,CS_GRACE=120,document={activeElement:null};
    function log(){return data.shiftLog;}function defs(){return data.shiftDefs;}function esc(s){return String(s);}function jsAttr(s){return "'"+s+"'";}
    function nowShift(){return L.shiftAt(new Date(),defs());}function shName(s){return L.shiftName(s,defs());}function devWho(){return '';}function acctName(){return 'ชาย';}function author(){return 'ชาย';}function whoOpts(){return '';}
    ${src}
    return {solo:solo,soloDay:soloDay,ssBack:ssBack,otOsSum:otOsSum,close:function(){renderClose();return el('close-bar');},who:function(){renderWho();return el('who-bar').innerHTML;}};`)(win, o.data, el, FakeDate);
  return { ...api, L: win.ShiftLog, RC: win.RosterCalc };
}
const at = (h, m = 0, d = 23) => new Date(2026, 11, d, h, m);
const staff = (more) => page({ role: 'staff', emp: CHAI, now: at(13), data: roster(), ...more });
const done = (sh, time, by) => ({ [`done-${D}-${sh}`]: { kind: 'done', date: D, shift: sh, time, by, at: 1 } });

describe('แถบล่าง: ปิดกะ', () => {
  it('พนักงาน = ทางลัดไปฟอร์มในหน้าวันนี้ ของกะตัวเอง (กะสายเข้าแล้วก็ยังเป็นกะเช้า) · เลยเวลาเลิกเป็นสีเหลือง', () => {
    const a = staff().close();
    expect(a.innerHTML).toContain('<b>กะเช้า</b> · เลิก 16:00');
    expect(a.innerHTML).toContain('<a class="cb-go" href="../?team=demo#close">🏁 ไปปิดกะ ›</a>');
    expect(a.innerHTML).not.toContain('csOpen(');
    expect(a.className).toBe('close-bar no-print');
    expect(staff({ now: at(16, 5) }).close().className).toContain('late');
    expect(staff({ now: at(15, 59) }).close().className).not.toContain('late');
  });
  it('ปิดแล้วเป็นสีเขียว กดแก้เปิดแผ่นเดิม · เพื่อนอีกกะปิดไม่เกี่ยวกับของฉัน', () => {
    const b = staff({ data: roster({ shiftLog: done('morning', '16:05', 'ชาย') }), now: at(16, 10) }).close();
    expect(b.className).toContain(' ok');
    expect(b.innerHTML).toContain('✓ <b>ปิดกะเช้าแล้ว</b> · เสร็จ 16:05 · ชาย');
    expect(b.innerHTML).toContain(`onclick="csOpen('${D}','morning')">แก้`);
    expect(staff({ data: roster({ shiftLog: done('evening', '19:00', 'ใจ') }), now: at(19, 10) }).close().innerHTML).toContain('#close');
  });
  it('หัวหน้า / พนักงานที่ยังไม่ผูกชื่อ / วันที่ไม่มีกะ — ปุ่มเดิม เปิดแผ่นปิดกะในหน้านี้', () => {
    const off = roster({ employees: [{ name: CHAI, nick: 'ชาย', group: 'A', dayOff: 3 }] });   // พุธ = วันหยุดประจำ
    for (const p of [page({ role: 'head', emp: CHAI, now: at(13), data: roster() }), page({ role: 'lead', emp: CHAI, now: at(13), data: roster() }),
      staff({ emp: '' }), staff({ data: off }), staff({ data: roster({ periods: [] }) })]) {
      expect(p.soloDay()).toBeNull();
      expect(p.close().innerHTML).toContain('<button type="button" class="cb-go" onclick="csOpen(');
    }
    expect(staff({ data: off }).solo()).toBe(CHAI);      // ยังเป็นหน้าของพนักงาน (งานค้างขึ้นก่อน) แค่ปุ่มกลับมา
  });
});

describe('แถบชื่อ: กะของฉัน ไม่มีปุ่ม OT ซ้ำ', () => {
  it('พนักงานเห็นกะตัวเอง ไม่ใช่กะที่เข้าล่าสุด · หัวหน้ายังมีปุ่ม OT', () => {
    expect(staff().who()).toContain('☀️ กะเช้า · 07:00-16:00');
    expect(staff().who()).not.toContain('who-ot');
    const h = page({ role: 'head', emp: '', now: at(13), data: roster() }).who();
    expect(h).toContain('กะสาย · ตอนนี้');
    expect(h).toContain('who-ot');
  });
  it('วันที่ไม่มีกะ (มาทำ OT วันหยุด) ปุ่ม OT ของฉันกลับมา — หน้าวันนี้ไม่มีช่องให้ลง', () => {
    expect(staff({ data: roster({ employees: [{ name: CHAI, nick: 'ชาย', group: 'A', dayOff: 3 }] }) }).who()).toContain('OT ของฉัน');
  });
});

describe('กล่องรายกะ: เหลือที่ลืมกรอกของวันก่อน + OT ของ OS', () => {
  const slots = (p, data, now) => [p.ssBack(p.L.oxSlots(data.osExtra, now, LATE)), p.ssBack(p.L.ordersSlots(data.shiftLog, now, LATE, 2, () => true)), p.ssBack(p.L.doneSlots(data.shiftLog, now, LATE, 2, () => true))]
    .map((l) => l.map((s) => s.date.slice(8) + s.shift[0]));
  const data = roster({ osExtra: { [`${D}|morning`]: { req: 3 }, '2026-12-22|morning': { req: 2 } } });
  it('พนักงาน: ของวันนี้ไม่ขึ้น แม้ OS เสริมที่ขอไว้ยังไม่ตอบ (ตอบตอนปิดกะในหน้าวันนี้)', () => {
    expect(slots(staff({ data }), data, at(13))).toEqual([['22m'], ['21m', '22m'], ['21m', '21e', '22m', '22e']]);
  });
  it('หัวหน้า: ครบเหมือนเดิม', () => {
    const [ox, ord, dn] = slots(page({ role: 'head', now: at(13), data }), data, at(13));
    expect([ox, ord, dn].every((l) => l.some((x) => x.startsWith('23')))).toBe(true);
  });
  it('ยอดบนปุ่ม OT นับแค่ของ OS (ประจำ + เสริม) ไม่รวมพนักงาน', () => {
    const d = roster({ ot: { [`${D}|${CHAI}`]: 2, [`${D}|โอเอส หนึ่ง`]: 1.5 }, osExtra: { [`${D}|morning`]: { ot: [{ name: 'เสริม ก', n: 1, h: 3 }] } } });
    const p = staff({ data: d }), o = p.RC.otOf(d, D, 'morning');
    expect([o.total, p.otOsSum(o)]).toEqual([6.5, 4.5]);
    expect(fn('renderOt')).toContain("var osOnly=_otDay!=='yday'&&!!soloDay();");
  });
  it('แผ่น OT: วันนี้ส่งไปหน้าวันนี้ · เมื่อวานยังลงของฉันได้ (ลืมกรอก) · แผ่นปิดกะ (แก้) ไม่ถาม OT ซ้ำ', () => {
    expect(fn('otFill')).toContain('if(me&&my&&my.day===d)h+=');
    expect(fn('otFill')).toContain("homeUrl('#ot')");
    expect(fn('otFill')).toContain('else if(me){');
    expect(fn('csFill')).toContain('if(window.RosterCalc&&!soloDay()){');
    // แก้เวลาปิดกะก่อนมียอดออเดอร์ได้ — ไม่บังคับช่องออเดอร์ที่ลงแยกในหน้าวันนี้
    expect(fn('csFill')).toContain('if(WmsShifts.order(defs(),d)[0]===s&&(!soloDay()||L.ordersOf(log(),d))){');
    expect(fn('csSave')).toContain("var ordOn=!!el('cs-ord')");
  });
});

describe('ลำดับในหน้า + ลิงก์ไปหน้าวันนี้', () => {
  it('พนักงาน: งานค้างขึ้นก่อนปุ่มจด ย้ายของจริงในหน้า · รายการยาวมีปุ่ม ＋ จดใหม่ · สลับบัญชีแล้วกลับที่เดิม', () => {
    const run = (who, n, pg) => {
      const order = pg.order, card = { after: (a, b) => { order.splice(0, 9, 'card', a, b); }, before: (a, b) => { order.splice(0, 9, a, b, 'card'); } }, go = {};
      new Function('solo', 'el', 'L', 'log', 'defs', fn('soloLay') + 'soloLay();')(() => who,
        (id) => ({ 'page-log': pg, 'open-card': card, 'ss-box': 'box', 'go-add': go })[id], { openItems: () => Array(n) }, () => ({}), () => LATE);
      return [order.join(), go.hidden];
    };
    const pg = { dataset: {}, order: ['act', 'box', 'card'], querySelector: () => 'act' };
    expect(run('', 9, pg)).toEqual(['act,box,card', true]);
    expect(run(CHAI, 2, pg)).toEqual(['card,act,box', true]);
    expect(run(CHAI, 3, pg)).toEqual(['card,act,box', false]);
    expect(run('', 9, pg)).toEqual(['act,box,card', true]);
  });
  it('โหลดตัวคิดวันของฉันชุดเดียวกับหน้าวันนี้ · กดย้อนกลับแล้วโหลดใหม่ ไม่ค้างว่ายังไม่ปิด', () => {
    expect(html.indexOf('src="../team-today.js"')).toBeGreaterThan(html.indexOf('src="../roster/roster-calc.js"'));
    expect(html.indexOf('src="../team-home.js"')).toBeGreaterThan(html.indexOf('src="../team-today.js"'));
    expect(html).toContain("window.addEventListener('pageshow',function(e){if(e.persisted)location.reload();});");
  });
  it('หน้าวันนี้รับ #close / #ot — กางฟอร์มครั้งเดียว ล้าง # · ปิดไปแล้วบอกว่าใครปิด · OT ตอบแล้วเปิดให้แก้', () => {
    const src = home.slice(home.indexOf('  function qkHash()'), home.indexOf('  qkHash();\n')) + home.slice(home.indexOf('  function qkGo()'), home.indexOf('  function qkOn()'));
    const go = (hash, rows) => {
      const out = [], loc = { hash, pathname: '/team/', search: '?team=demo' };
      const f = new Function('location', 'history', 'rows', 'out', `var qkWant='',qkRows=rows,qkShow=false;function qkOpen(k){out.push('open '+k+(qkShow?' show':''));}function qkSay(t){out.push(t);}${src};qkHash();var w=qkWant;if(w)qkGo();return [w,qkWant];`);
      const w = f(loc, { replaceState: (a, b, u) => { loc.hash = ''; out.push(u); } }, rows, out);
      return [w, out];
    };
    const close = { k: 'close', sh: 'morning', label: 'ปิดกะเช้า', hint: 'หญิง ปิดแล้ว 16:02' };
    expect(go('#close', [close])).toEqual([['close', ''], ['/team/?team=demo', 'open close|morning']]);
    expect(go('#close', [{ ...close, done: true }])[1][1]).toBe('ปิดกะเช้า — หญิง ปิดแล้ว 16:02');
    expect(go('#ot', [{ k: 'ot', done: true }])[1][1]).toBe('open ot show');
    expect(go('#close', [])[1][1]).toBe('วันนี้ไม่มีกะของคุณในตารางกะ');
    expect(go('#tasks', [close])).toEqual([['', ''], []]);
    expect(home).toContain('if (qkWant && t && staff && qkOn()) qkGo();');
  });
});
