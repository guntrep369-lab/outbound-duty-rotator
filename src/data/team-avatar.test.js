/**
 * รูปประจำตัว 16 แบบ — เลือกเองในแผ่น "ฉัน" / ท้ายเมนูข้าง · จำไว้กับบัญชี (ไม่ต้องแก้ฐาน)
 * + น้องกล่องบอกสถานะ (mood-*) อยู่ถูกที่
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (f) => fs.readFileSync(path.resolve(__dirname, '../../public', f), 'utf8');
const has = (n) => fs.existsSync(path.resolve(__dirname, '../../public/team/art', n + '.webp'));

function db(win = {}) {
  win.localStorage = win.localStorage || { s: {}, getItem(k) { return this.s[k] ?? null; }, setItem(k, v) { this.s[k] = String(v); }, removeItem(k) { delete this.s[k]; } };
  win.crypto = globalThis.crypto;
  new Function('window', read('team/team-db.js'))(win);
  return win.TeamDB;
}
/** team-shell.js บนหน้าปลอมที่ไม่มีเมนู — ใช้แค่ตัวที่คืน HTML */
function shell() {
  const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, setAttribute() {}, addEventListener() {} });
  const win = { document: { documentElement: el(), head: el(), body: null, createElement: el, querySelectorAll: () => [], querySelector: () => null, addEventListener() {} },
    addEventListener() {}, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, navigator: {} };
  new Function('window', 'URL', read('team/team-shell.js'))(win, URL);
  return win.TeamShell;
}
const O = { base: 'https://x.test/team/', name: 'บอย', role: 'staff', roleLabel: 'พนักงาน', onAvatar() {} };

describe('รูปประจำตัว', () => {
  const S = shell();
  it('16 แบบ มีไฟล์ครบ ชื่อไม่ซ้ำ ไฟล์เล็ก', () => {
    expect(S.AVATARS.length).toBe(16);
    expect(new Set(S.AVATARS.map((a) => a.name)).size).toBe(16);
    for (const a of S.AVATARS) {
      expect(has(a.id), a.id).toBe(true);
      expect(fs.statSync(path.resolve(__dirname, '../../public/team/art', a.id + '.webp')).size).toBeLessThan(40 * 1024);
    }
  });
  it('เลือกแล้วขึ้นที่ปุ่ม "ฉัน" · แผ่น "ฉัน" · ท้ายเมนูข้าง — ยังไม่เลือก = น้องกล่องเดิม', () => {
    const on = { ...O, avatar: 'av-07' };
    expect(S.avSrc(on)).toBe('https://x.test/team/art/av-07.webp');
    expect(S.tabsHtml(on)).toContain('art/av-07.webp');
    expect(S.sheetHtml(on)).toContain('art/av-07.webp');
    expect(S.html(on)).toContain('art/av-07.webp');
    expect(S.tabsHtml(O)).not.toContain('art/av-');
    expect(S.sheetHtml(O)).toContain('art/mascot-hello.webp');
    expect(S.sheetHtml(O)).toContain('data-tsh="avatar"');
  });
  it('ค่าแปลก ๆ ไม่ถูกเอาไปต่อเป็นที่อยู่รูป · เปิดเลือกไม่ได้ (ออฟไลน์) = ไม่มีปุ่ม', () => {
    for (const bad of ['../x', 'av-17', 'av-00', '"><img', 5, null, undefined]) expect(S.avSrc({ ...O, avatar: bad })).toBe('');
    const off = { ...O, avatar: 'av-02', onAvatar: null };
    expect(S.sheetHtml(off)).not.toContain('data-tsh="avatar"');
    expect(S.html(off)).not.toContain('data-tsh="avatar"');
    expect(S.sheetHtml(off)).toContain('art/av-02.webp');
  });
  it('หน้าต่างเลือก: ติ๊กรูปปัจจุบัน · มีชื่อให้คนใช้เสียงอ่าน', () => {
    const h = S.avHtml({ ...O, avatar: 'av-03' });
    expect((h.match(/role="radio"/g) || []).length).toBe(16);
    expect(h).toMatch(/aria-checked="true" data-av="av-03"/);
    expect((h.match(/aria-checked="true"/g) || []).length).toBe(1);
    expect(h).toContain('aria-label="หมวกนิรภัย"');
    expect(h).toContain('data-av=""');
  });
  it('โหมดซ้อม: จำไว้กับบัญชี — ออกแล้วเข้าใหม่ยังอยู่ · ค่าผิด = ล้าง', async () => {
    const D = db().mem ? db() : null;
    const store = { s: {}, getItem(k) { return this.s[k] ?? null; }, setItem(k, v) { this.s[k] = String(v); } };
    const m = D.mem(store);
    await expect(m.setAvatar('av-01')).rejects.toThrow(/ล็อกอิน/);
    await m.signUp('a@x.test', 'secret1');
    expect(await m.setAvatar('av-05')).toBe('av-05');
    expect((await m.session()).avatar).toBe('av-05');
    await m.signOut();
    expect((await m.signIn('a@x.test', 'secret1')).avatar).toBe('av-05');
    expect(await D.mem(store).session()).toMatchObject({ avatar: 'av-05' });
    expect(await m.setAvatar('../../x')).toBe('');
    expect((await m.session()).avatar).toBeUndefined();
  });
  it('ของจริง: เก็บใน user_metadata ของบัญชีตัวเอง · อ่านกลับจาก session', () => {
    const s = read('team/team-db.js');
    expect(s).toContain('c.auth.updateUser({ data: { avatar: id || null } })');
    expect(s).toContain("avatarId((s.user.user_metadata || {}).avatar)");
    // สิทธิ์ในฐานต้องไม่ขึ้นกับ user_metadata (เจ้าของบัญชีแก้เองได้)
    expect(read('../supabase/team.sql')).not.toMatch(/user_metadata/);
  });
  it('หน้าแอปทีมกับทุกหน้าที่ผ่านประตูส่งรูปให้เมนู', () => {
    expect(read('team/index.html')).toMatch(/avatar: \(sess && sess\.avatar\) \|\| '', onAvatar:/);
    expect(read('team/team-gate.js')).toMatch(/avatar: w \? w\.avatar \|\| '' : '', onAvatar:/);
  });
});

describe('น้องกล่องบอกสถานะ', () => {
  it('ทุกรูป mood-* ที่หน้าใช้มีไฟล์จริง และถูกใช้ครบ 6 แบบ', () => {
    const pages = ['team/index.html', 'team/team-gate.js', 'team/store/index.html', 'team/pickup/index.html'].map(read).join('\n');
    for (const k of ['offline', 'error', 'notfound', 'party', 'sleep', 'search']) {
      expect(has('mood-' + k), k).toBe(true);
      expect(pages, k).toMatch(new RegExp(`mood-${k}|'${k}'`));
    }
  });
  it('ส่งมอบด่วน: โหลดไม่ได้และไม่มีข้อมูล บอกว่าโหลดไม่ได้ ไม่ใช่ "ยังไม่มีรายการ"', () => {
    expect(read('team/pickup/index.html')).toContain('if ((!L.loaded || (L.err && !all.length)) && !rows.length)');
  });
});
