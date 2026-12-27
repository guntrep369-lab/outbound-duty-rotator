// บัญชีโลจิส: หน้าแรกที่ไปถึง ลิงก์ส่งไฟล์ / แจ้งยกเลิกที่ไม่มีรหัส ที่อยู่เดิมของหน้างานโลจิส และแท็บสมาชิก (ตัวหน้าออเดอร์ / วางไฟล์ → team-order-page.test.js)
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const team = path.resolve(__dirname, '../../public/team'), read = (f) => fs.readFileSync(path.join(team, f), 'utf8');
const into = read('logis/logis-in.js'), send = read('scan/send.html'), tell = read('scan/tell.html');

describe('หน้าส่งไฟล์ / แจ้งยกเลิก เปิดได้สองทาง', () => {
  it('มีรหัสในลิงก์ = ไม่ต้องล็อกอินเหมือนเดิม ไม่โหลดอะไรของทีม · ไม่มีรหัส = บัญชีโลจิส', () => {
    [[send, 'send'], [tell, 'tell']].forEach(([s, page]) => {
      expect(s).not.toMatch(/<script src="[^"]*team-(gate|db|shell|ui|tabs)\.js/); expect(s).toContain('<script src="../logis/logis-in.js"></script>');
      expect(s).toContain("const k = token(); if (!k) { if (!G.LogisIn.go('" + page + "')) $('x-err').innerHTML = G.LogisIn.lost('" + page + "'); return; }");
    });
  });
  function run(cache, search = '') {
    const store = new Map(cache ? [['wms:team:me', JSON.stringify(cache)]] : []); let to = '';
    const w = { document: { currentScript: { src: 'https://x.test/app/team/logis/logis-in.js' } }, location: { search, replace: (u) => { to = u; } }, localStorage: { getItem: (k) => store.get(k) || null }, URL, JSON };
    w.window = w; vm.runInNewContext(into, w); return { L: w.LogisIn, to: () => to };
  }
  it('เครื่องที่ไม่เคยล็อกอิน (หรือล็อกอินคนละโหมด) อยู่หน้าเดิม บอกให้ขอลิงก์หรือเข้าสู่ระบบ', () => {
    for (const [c, q] of [[null, ''], [{ uid: 'u', mode: 'demo' }, ''], [{ uid: 'u', mode: 'live' }, '?team=demo'], [{ mode: 'live' }, '']]) { const { L, to } = run(c, q); expect(L.go('send')).toBe(false); expect(to()).toBe(''); }
    expect(run(null).L.lost('tell')).toContain('href="https://x.test/app/team/?next=tell"'); expect(run(null, '?team=demo').L.lost('send')).toContain('href="https://x.test/app/team/?team=demo&next=send"');
  });
  it('เครื่องที่ล็อกอินไว้ไปหน้าจริง: ส่งไฟล์ → วางไฟล์ · แจ้งยกเลิก → ออเดอร์', () => {
    const me = { uid: 'u', mode: 'live' }, a = run(me); expect(a.L.go('send')).toBe(true); expect(a.to()).toBe('https://x.test/app/team/files/'); const b = run(me); b.L.go('tell'); expect(b.to()).toBe('https://x.test/app/team/orders/'); const c = run({ uid: 'u', mode: 'demo' }, '?team=demo'); c.L.go('tell'); expect(c.to()).toBe('https://x.test/app/team/orders/?team=demo');
  });
  it('ที่อยู่เดิมของหน้างานโลจิสส่งต่อ ไม่มีจอเก่าค้าง', () => {
    const s = read('logis/index.html'); expect(s).toContain("location.replace((location.hash === '#bi' ? '../files/' : '../orders/') + location.search)"); expect(s).not.toMatch(/<script src=/); ['logis/logis-app.js', 'logis/bi-tab.js', 'truck/truck-app.js', 'scan/scan-tagtab.js'].forEach((f) => expect(fs.existsSync(path.join(team, f)), f).toBe(false));
  });
});

describe('หน้าแรกกับแท็บสมาชิก', () => {
  const s = read('index.html');
  it('บัญชีโลจิสไปหน้าออเดอร์ (ติ๊กแค่วางไฟล์ = ไปวางไฟล์) ไม่เห็นหน้าแรกของทีม · ปิดอยู่หรือยังไม่มีเมนูบอกให้ติดต่อหัวหน้า · คนในทีมมาก่อนเสมอ', () => {
    expect(s).toContain('var lg = !(me.member && me.member.active) && me.logis;'); expect(s).toContain('if (lg && lg.active && lg.menus.length) return logisHome(lg);'); expect(s).toContain("lg.active ? 'ยังไม่ได้เปิดเมนูให้' : 'บัญชีนี้ถูกปิดใช้งาน'");
    const fn = s.slice(s.indexOf('  function logisHome(lg) {'), s.indexOf('  /** ตัดสินว่าคนนี้ต้องเห็นหน้าไหน'));
    const go = (menus, search = '') => { let to = '', me = null; vm.runInNewContext(fn + ';logisHome(lg)', { lg: { name: 'ก', menus }, Q: '', sess: { uid: 'u', email: 'a@t.test' }, db: { mode: 'live' }, decodeURIComponent, location: { search, replace: (u) => { to = u; } }, localStorage: { setItem: (k, v) => { me = JSON.parse(v); } }, JSON }); return [to, me]; };
    expect(go(['stat', 'tag'])[0]).toBe('orders/'); expect(go(['tell'])[0]).toBe('orders/'); expect(go(['send'])[0]).toBe('files/'); expect(go(['send', 'tell'])[0]).toBe('orders/'); expect(go(['send', 'tell'], '?next=send')[0]).toBe('files/'); expect(go(['tag', 'stat'], '?next=files')[0]).toBe('files/');
    expect(go(['stat'], '?next=send')[0]).toBe('orders/'); expect(go(['stat'], '?next=orders&at=find%3DSO-1')[0]).toBe('orders/#find=SO-1'); expect(go(['send'], '?next=tell')[0]).toBe('files/');
    expect(go(['stat'])[1]).toEqual({ uid: 'u', email: 'a@t.test', name: 'ก', role: 'logis', menus: ['stat'], mode: 'live' });
  });
  it('อนุมัติเป็นโลจิสต้องติ๊กเมนูอย่างน้อย 1 · ไม่ผ่านทางอนุมัติของทีม · เอาออกต้องกดซ้ำ · ฐานยังไม่มีส่วนนี้ = ไม่โชว์', () => {
    expect(s).toContain("if (b.getAttribute('data-act') === 'ok' && lgs && !lgPicked(tr).length) return say("); expect(s).toContain("await db.logisSet(u, '', lgPicked(tr), true)"); expect(s).toContain("else if (b.getAttribute('data-act') === 'ok') { await db.approve(u,");
    expect(s).toContain("if (!b.getAttribute('data-arm'))"); expect(s).toContain('await db.logisDrop(u)'); expect(s).toContain('isHead() ? await db.logisList().catch(function () { return null; }) : null'); expect(s).toContain("$('lg-box').hidden = !isHead() || !lists.logis;"); expect(s).toContain("!!lists.logis) + '</td>'");
  });
});
