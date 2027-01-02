// แอปทีม — ตรวจตามกฎ web-design-guidelines ทุกหน้า (ใช้ง่ายทุกเครื่อง: คีย์บอร์ด · โปรแกรมอ่านจอ · มือถือ)
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const read = p => fs.readFileSync(path.resolve(__dirname, '../../public/team', p), 'utf8');
const PAGES = ['index.html', 'roster/index.html', 'roster/hr.html', 'shiftlog/index.html', 'shiftlog/logis.html', 'store/index.html', 'skill/index.html', 'skill/view.html', 'remind/index.html', 'scan/index.html', 'pick/index.html', 'daily/index.html', 'dash/index.html', 'stats/index.html'];
const MENU_PAGES = ['index.html', 'roster/index.html', 'shiftlog/index.html', 'store/index.html', 'skill/index.html', 'remind/index.html', 'scan/index.html', 'pick/index.html', 'daily/index.html', 'dash/index.html', 'stats/index.html'];

describe('ทุกหน้าในแอปทีม', () => {
  it('โหลด team-ui.js — กรอกผิดขึ้นข้อความแดงใต้ช่อง + กดปุ่มรัวๆ บนมือถือไม่ซูม', () => {
    PAGES.forEach(p => expect(read(p), p).toMatch(/<script src="(\.\.\/)?team-ui\.js"><\/script>/));
    const ui = read('team-ui.js');
    expect(ui).toContain('{touch-action:manipulation}');
    expect(ui).toContain("b.className = 'fld-err'; b.setAttribute('role', 'alert');");
    expect(ui).toContain("t.setAttribute('aria-invalid', 'true');");
    expect(ui).toContain('G.fieldErr = fieldErr; G.fieldSel = fieldSel; G.fieldErrOff = fieldErrOff;');
  });
  it('ไม่มีหน้าไหนห้ามซูมจอ', () => {
    PAGES.forEach(p => expect(read(p), p).not.toMatch(/user-scalable=no|maximum-scale=1/));
  });
  it('ปุ่มสัญลักษณ์ทุกปุ่มมีชื่อปุ่ม (ⓘ i ✕ × ↑ ‹ › ✓ ＋ ✎)', () => {
    PAGES.forEach(p => {
      const bad = (read(p).match(/<button[^>]*>(ⓘ|i|✕|×|↑|↓|‹|›|✓|＋|✎)<\/button>/g) || []).filter(b => !/aria-label=/.test(b));
      expect(bad, p).toEqual([]);
    });
  });
  it('ไม่มี transition:all (เปลี่ยนเฉพาะสีที่ต้องเปลี่ยน)', () => {
    PAGES.forEach(p => expect(read(p), p).not.toMatch(/transition:\s*all/));
  });
  it('หน้าที่มีเมนู: ปุ่ม "ข้ามไปเนื้อหา" ชี้ไปที่เนื้อหาหลักของหน้า (ไม่เปลี่ยน # ในที่อยู่เว็บ)', () => {
    MENU_PAGES.forEach(p => expect(read(p), p).toMatch(/role="main" data-main>/));
    const sh = read('team-shell.js');
    expect(sh).toContain("a.className = 'tsh-skip no-print'; a.href = '#'; a.textContent = 'ข้ามไปเนื้อหา';");
    expect(sh).toContain("a.addEventListener('click', function (e) { e.preventDefault();");
    expect(sh).toContain("if (!m.hasAttribute('tabindex')) m.setAttribute('tabindex', '-1');");
    expect(sh).toContain('.tsh-skip:focus{top:8px;');
    expect(sh).toMatch(/function mount\(o\) \{\n {4}last = o = o \|\| last \|\| \{\};\n {4}skipLink\(\);/);
  });
});

describe('ตารางกะ', () => {
  const html = read('roster/index.html');
  it('แท็บอยู่ในที่อยู่เว็บ — รีเฟรช / ส่งลิงก์ต่อแล้วเปิดแท็บเดิม · ตารางกะไม่มี #', () => {
    expect(html).toContain("var _h=id==='schedule'?'':'#'+id;if(location.hash!==_h)history.replaceState(null,'',location.pathname+location.search+_h);");
    expect(html).toContain("if(/^#(employees|leave|periods|shifts|holidays|kpi)$/.test(location.hash))showPage(location.hash.slice(1));");
  });
  it('ช่องในตารางใช้คีย์บอร์ดได้แบบ Excel — ลูกศรเลื่อน · Enter/Space/F2 เปิดเมนู · Esc กลับช่องเดิม', () => {
    expect(html).toContain("var GRIDS=['schedule-out','kpi-tbody']");
    expect(html).toContain("if(e.key==='Enter'||e.key===' '||e.key==='F2'){e.preventDefault();e.stopPropagation();_gBack=gPos(td);td.click();gPopFocus();return;}");
    expect(html).toContain("var d={ArrowLeft:[0,-1],ArrowRight:[0,1],ArrowUp:[-1,0],ArrowDown:[1,0]}[e.key];");
    // Tab เข้าตารางได้ทีละตาราง — ช่องเดียวมี tabindex=0
    expect(html).toContain('[].forEach.call(cells,function(td){td.tabIndex=-1;});');
    expect(html).toContain('(gAt(_gLast[id])||cells[0]).tabIndex=0;');
    // ปิดเมนูแล้วกลับช่องเดิม
    expect(html).toContain("closeModal('ox-modal');closeModal('ck-modal');closeModal('mv-modal');gReturn();}");
    expect(html).toContain("function closeKPIInp(){document.getElementById('kpi-overlay').classList.remove('open');gReturn();}");
    expect(html).toContain('#schedule-out td[onclick]:focus-visible,#kpi-tbody td[onclick]:focus-visible{outline:2px solid var(--primary);outline-offset:-2px}');
  });
  it('ไม่มีกล่องเด้ง — กรอกผิดขึ้นใต้ช่อง · ข้อความอื่นขึ้นใต้ปุ่มที่กด', () => {
    expect(html).not.toMatch(/(?<![.\w])alert\(/);
    expect(html).toContain("if(!n){fieldErr('#ei-name','กรุณากรอกชื่อ');return;}");
    expect(html).toContain("if(!nm){fieldErr('#em-name','กรุณากรอกชื่อ');return;}");
    expect(html).toContain("if(!s){fieldErr('#pi-start','กรุณาเลือกวันเริ่ม');return;}");
    expect(html).toContain("if(!ok)fieldErr(bad,'ใส่เป็นจำนวนคนเต็ม ๆ เช่น 3');");
    expect(html).toContain("rsMsg('สร้าง 12 คาบใหม่เรียบร้อย',true);");
    expect(html).toContain('function rsMsg(msg,ok){');
  });
  it('ช่องที่ไม่มีป้ายชื่อ มีชื่อแล้ว (คาบ · KPI · ช่องแก้ในตาราง)', () => {
    expect(html).toContain('<select id="sel-period" class="period-select" aria-label="คาบ"');
    expect(html).toContain('<input id="kpi-inp-val" type="number" step="0.01" placeholder="0" aria-labelledby="kpi-inp-title kpi-inp-sub">');
    expect(html).toContain('<input id="ipop-input" type="text" autocomplete="off" aria-labelledby="ipop-title">');
    expect(html).toContain('<select id="ipop-select" style="display:none" aria-labelledby="ipop-title">');
  });
  it('หน้าต่างเด้งบนมือถือ เลื่อนสุดแล้วหน้าหลังไม่เลื่อนตาม · ช่อง KPI เห็นกรอบตอนกด Tab', () => {
    expect(html).toMatch(/\.overlay\{[^}]*overscroll-behavior:contain/);
    expect(html).toMatch(/\.kpi-inp-overlay\{[^}]*overscroll-behavior:contain/);
    expect(html).toContain('.kpi-inp-box input[type=number]:focus{border-color:var(--primary);outline:none;box-shadow:0 0 0 3px var(--primary-l)}');
  });
  it('หัวข้อกล่องเป็นหัวข้อจริงสำหรับโปรแกรมอ่านจอ', () => {
    expect(html).not.toContain('<div class="card-title');
    expect((html.match(/<div role="heading" aria-level="3" class="card-title/g) || []).length).toBe(9);
  });
});

describe('หน้าแรก / สมาชิก / ตั้งค่า / งานหัวหน้า', () => {
  const html = read('index.html');
  it('ข้อความแจ้งผล 9 จุด โปรแกรมอ่านจออ่านให้ (role=status)', () => {
    ['load', 'auth', 'first', 'join', 'pw', 'tk', 'team', 'imp', 'bk'].forEach(k =>
      expect(html, k).toMatch(new RegExp(`id="${k}-msg" role="status"`)));
  });
  it('ช่องในตารางสมาชิกมีชื่อช่อง', () => {
    expect(html).toContain(`value="' + esc(m.name) + '" aria-label="ชื่อ">' + pend + '</td>'`);
    expect(html).toContain(`'<select ' + attr + ' aria-label="เป็นใครในตารางกะ">`);
    expect(html).toContain('<label for="pw-new">รหัสผ่านใหม่</label>');
    expect(html).toContain(`return '<select ' + attr + ' aria-label="บทบาท">'`);
  });
});

describe('ลิงก์ HR / ลิงก์ Logis', () => {
  it('ช่องค้นหามีชื่อ · ลืมใส่รหัสขึ้นใต้ช่อง ไม่มีกล่องเด้ง', () => {
    [['roster/hr.html', 'ใส่รหัส HR'], ['shiftlog/logis.html', 'ใส่รหัสดู']].forEach(([p, m]) => {
      const h = read(p);
      expect(h, p).toMatch(/<input id="q" type="search" autocomplete="off" aria-label="ค้นหา/);
      expect(h, p).toContain(`if(!code){fieldErr('#s-code','${m}');return;}`);
      expect(h, p).not.toMatch(/(?<![.\w])alert\(/);
    });
  });
});
