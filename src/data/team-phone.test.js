// แอปทีมบนมือถือ — ช่องกรอกไม่ทำให้ iPhone ซูม · ตารางกว้างเป็นการ์ด (จอใหญ่ / พิมพ์ เป็นตารางเดิม) · พนักงานไม่เห็น KPI
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const read = p => fs.readFileSync(path.resolve(__dirname, '../../public/team', p), 'utf8');
const ui = read('team-ui.js'), roster = read('roster/index.html'), log = read('shiftlog/index.html'), skill = read('skill/index.html'), home = read('index.html');
const fn = (src, name) => { const i = src.indexOf('function ' + name + '('); return src.slice(i, src.indexOf('\n}', i) + 2); };

describe('ฐานร่วม (team-ui.js)', () => {
  it('ช่องกรอกบนมือถือ 16px ทุกหน้า — เว้นช่องที่ตั้งใจให้ใหญ่กว่า · ไม่แตะตอนพิมพ์', () => {
    expect(ui).toContain("'@media screen and (max-width:1023px){' +");
    expect(ui).toContain('select,textarea{font-size:16px!important}');
    for (const big of ['.stepper .inp', '.mm-step input', '.kpi-inp-box input']) expect(ui).toContain(big);
  });
  it('การ์ดใช้เฉพาะจอ ≤ 640px ไม่ใช้ตอนพิมพ์ — ฐานและทุกหน้า', () => {
    expect(ui).toContain("'@media screen and (max-width:640px){' +\n      'table.pcard,table.pcard>tbody{display:block;");
    for (const [n, h] of Object.entries({ roster, log, skill, home })) {
      // กติกา .pcard ทุกบรรทัดต้องอยู่ในบล็อก @media screen ... 640px
      const css = h.slice(h.indexOf('<style'), h.lastIndexOf('</style>')).replace(/\/\*[\s\S]*?\*\//g, '');
      const out = css.replace(/@media screen and \(max-width:640px\)\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, '');
      expect(css, n).toContain('.pcard');
      expect(out, n).not.toContain('.pcard');
    }
  });
});

describe('ตารางที่เป็นการ์ดบนมือถือ', () => {
  it('ตารางกะ: พนักงาน + Outsource + การลา + กะ + KPI', () => {
    expect(roster.match(/<table class="mtbl emp-t pcard">/g)).toHaveLength(2);
    for (const c of ['mtbl lv-tbl pcard', 'mtbl sh-tbl pcard', 'kpi-tbl pcard']) expect(roster).toContain('<table class="' + c + '">');
    for (const l of ['ชื่อ', 'เข้า', 'ออก', 'รับงานต่อ']) expect(roster).toContain('data-l="' + l + '"');
    expect(roster).toContain(`<td data-l="'+k.label+'" onclick="openKPIInp(`);
  });
  it('การลา: ช่องมีป้ายบอกชื่อ ศูนย์ยังเป็น · เหมือนเดิม', () => {
    const lvNum = new Function(fn(roster + '\n}', 'lvNum').split('\n')[0] + ';return lvNum;')();
    expect(lvNum(2, '', 'ลาป่วย')).toBe('<td class="lv-n" data-l="ลาป่วย">2</td>');
    expect(lvNum(0)).toBe('<td class="lv-n lv-0">·</td>');
    expect(lvNum(1, '15 นาที', 'มาสาย')).toBe('<td class="lv-n" data-l="มาสาย">1<small>15 นาที</small></td>');
  });
  it('สมาชิกทีม + คำขอเข้าทีม + บัญชีโลจิส: สิทธิ์ / คนในตารางกะ / เมนู / ใช้งาน มีป้าย', () => {
    expect(home.match(/<table class="tm-t mem-t pcard">/g)).toHaveLength(3); expect(home).toContain("(lgs ? 'เห็นเมนู' : 'เป็นใครในตารางกะ')");
    for (const l of ['เป็นใครในตารางกะ', 'สิทธิ์', 'เห็นเมนู', 'ใช้งาน', 'ปิดกะเดือนนี้', 'แก้ล่าสุด']) expect(home).toContain('data-l="' + l + '"');
  });
  it('พาสปอร์ตทักษะ › ตั้งค่า: ชื่อของรางวัลกว้างเต็มแถว', () => {
    for (const c of ['sk', 'rw', 'bn']) expect(skill).toContain('<table class="t set-t ' + c + ' pcard">');
    expect(skill).toContain('.set-t.rw>tbody>tr>td:first-child{grid-column:1/-1}');
  });
});

describe('สมุดกะ › สรุปเดือน — ตารางยาวพับไว้บนมือถือ', () => {
  const mk = () => {
    const els = {};
    const node = (id, attrs) => {
      const cl = new Set(id === 'dn-x' ? ['m-fold'] : []);
      return els[id] = { id, attrs, textContent: '', hidden: false,
        getAttribute(k) { return this.attrs[k] ?? null; }, setAttribute(k, v) { this.attrs[k] = v; },
        classList: { contains: c => cl.has(c), toggle(c, on) { const v = on === undefined ? !cl.has(c) : on; if (v) cl.add(c); else cl.delete(c); return v; } } };
    };
    node('dn-x', {}); node('dn-more', { 'aria-expanded': 'false', 'aria-controls': 'dn-x' });
    const api = new Function('el', fn(log, 'mFold') + fn(log, 'mMore') + 'return {mFold,mMore};')(id => els[id]);
    return { els, ...api };
  };
  it('พับไว้ก่อน กดแล้วกาง กดอีกทีพับ · วาดใหม่ไม่พับทิ้ง', () => {
    const { els, mFold, mMore } = mk(), b = els['dn-more'], x = els['dn-x'];
    mMore('dn-more', 'งานเสร็จรายวัน 22 วัน', 40);
    expect(b.textContent).toBe('▾ ดู งานเสร็จรายวัน 22 วัน'); expect(x.classList.contains('m-fold')).toBe(true);
    mFold(b);
    expect(b.attrs['aria-expanded']).toBe('true'); expect(b.textContent).toBe('▴ ซ่อน งานเสร็จรายวัน 22 วัน'); expect(x.classList.contains('m-fold')).toBe(false);
    mMore('dn-more', 'งานเสร็จรายวัน 23 วัน', 41);
    expect(x.classList.contains('m-fold')).toBe(false);
    mFold(b); expect(x.classList.contains('m-fold')).toBe(true);
  });
  it('เดือนที่ไม่มีข้อมูล: ไม่มีปุ่ม และเห็นข้อความว่าง', () => {
    const { els, mMore } = mk();
    mMore('dn-more', 'งานเสร็จรายวัน 0 วัน', 0);
    expect(els['dn-more'].hidden).toBe(true); expect(els['dn-x'].classList.contains('m-fold')).toBe(false);
  });
  it('พับเฉพาะบนจอมือถือ — จอใหญ่กับตอนพิมพ์เห็นตารางตลอด ไม่มีปุ่ม', () => {
    expect(log).toContain('.m-more,.m-more[hidden]{display:none}\n@media screen and (max-width:640px){');
    expect(log.replace(/@media screen and \(max-width:640px\)\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, '')).not.toContain('.m-fold{');
  });
});

describe('พนักงานไม่เห็น KPI', () => {
  const run = role => {
    const calls = [], tab = k => ({ k, on: false, getAttribute: () => k, classList: { toggle(c, v) { this.o.on = v; }, o: null } });
    const tabs = ['schedule', 'kpi'].map(tab); tabs.forEach(t => { t.classList.o = t; });
    const G = { TeamGate: role === undefined ? undefined : { role: () => role } };
    const document = { querySelectorAll: s => (s === '.mod-tab' ? tabs : []), getElementById: () => ({ classList: { add() {} } }) };
    const showPage = new Function('window', 'TeamGate', 'document', 'location', 'history', 'renderSchedule', 'renderKPI',
      'var curPage="";' + fn(roster, 'kpiOff').split('\n')[0] + '\n' + fn(roster, 'showPage') + ';return showPage;')(
      G, G.TeamGate, document, { hash: '', pathname: '/', search: '' }, { replaceState() {} }, () => calls.push('schedule'), () => calls.push('kpi'));
    showPage('kpi');
    return [calls, tabs.filter(t => t.on).map(t => t.k)];
  };
  it('พนักงานเปิด #kpi หรือกดแท็บ → ได้ตารางกะแทน · หัวหน้า / หัวหน้ากะยังเปิดได้', () => {
    expect(run('staff')).toEqual([['schedule'], ['schedule']]);
    for (const r of ['head', 'lead', undefined]) expect(run(r), String(r)).toEqual([['kpi'], ['kpi']]);
  });
  it('แท็บ KPI ซ่อนก่อนเปิดม่าน และ hidden ชนะ .mod-tab', () => {
    expect(roster).toContain('.mod-tab[hidden]{display:none}');
    expect(roster).toMatch(/TeamGate\.ready\.then\(function\(\)\{\n {2}if\(!kpiOff\(\)\)return;[\s\S]{0,140}t\.hidden=true;\n {2}if\(curPage==='kpi'\)showPage\('schedule'\);/);
  });
});

describe('หน้าวันนี้ของพนักงาน', () => {
  it('มีปุ่มส่งมอบด่วน ไม่ต้องเข้า ฉัน ก่อน', () => {
    expect(home).toContain(`<a class="btn" href="pickup/' + Q + '">🛵 ส่งมอบด่วน</a>`);
  });
});
