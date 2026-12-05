/**
 * หน้าในแอปทีม (ตารางกะ สมุดกะ) และหน้าให้คนนอก (HR / Logis) — ต่อกับแอปทีม ไม่ใช่ชีต / ประตู WMS
 * team-share.js: หน้าคนนอกเรียกฟังก์ชันในฐานด้วยรหัส ได้ข้อความไทยเมื่อผิด
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (p) => fs.readFileSync(path.resolve(__dirname, '../../public', p), 'utf8');
const CFG = { url: 'https://abcd.supabase.co', anonKey: 'sb_publishable_test' };

function load(search = '', cfg = CFG) {
  const win = { TEAM_CONFIG: cfg, location: { search } };
  new Function('window', 'globalThis', read('team/team-db.js'))(win, win);
  new Function('window', read('team/team-share.js'))(win);
  return win;
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('team-share.js — หน้าคนนอกอ่านจากแอปทีม', () => {
  it('ส่งรหัสไปฟังก์ชันของหน้านั้น ด้วย publishable key ในหัว apikey เท่านั้น (ไม่มี Bearer)', async () => {
    const fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ app: 'roster', hr: true, data: {} }) }));
    vi.stubGlobal('fetch', fetch);
    const w = load();
    expect(w.TeamShare.ready()).toBe(true);
    await expect(w.TeamShare.call('hr', 'รหัส-hr-1')).resolves.toEqual({ app: 'roster', hr: true, data: {} });
    const [url, opt] = fetch.mock.calls[0];
    expect(url).toBe('https://abcd.supabase.co/rest/v1/rpc/team_share_hr');
    expect(opt.method).toBe('POST');
    expect(opt.headers).toEqual({ apikey: 'sb_publishable_test', 'Content-Type': 'application/json' });
    expect(JSON.parse(opt.body)).toEqual({ p_token: 'รหัส-hr-1' });
    await w.TeamShare.call('logis', 'x');
    expect(fetch.mock.calls[1][0]).toBe('https://abcd.supabase.co/rest/v1/rpc/team_share_logis');
  });

  it('รหัสผิด / ยังไม่เปิดหน้า — ข้อความจากฐาน (ไทย) ผ่านตรง', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 400, json: async () => ({ code: 'P0001', message: 'รหัส HR ไม่ถูกต้อง' }) }));
    await expect(load().TeamShare.call('hr', 'ผิด')).rejects.toThrow('รหัส HR ไม่ถูกต้อง');
  });

  it('เน็ตหลุด · คำตอบไม่ใช่ JSON · โหมดซ้อม · หน้าแปลก', async () => {
    vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch'); });
    await expect(load().TeamShare.call('hr', 'a')).rejects.toThrow('ต่อเน็ตไม่ได้');
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 503, json: async () => { throw new Error('html'); } }));
    await expect(load().TeamShare.call('hr', 'a')).rejects.toThrow('แอปทีมไม่ตอบ (503)');
    const demo = load('?team=demo');
    expect(demo.TeamShare.ready()).toBe(false);
    await expect(demo.TeamShare.call('hr', 'a')).rejects.toThrow('โหมดซ้อม');
    await expect(load('', { url: '', anonKey: '' }).TeamShare.call('hr', 'a')).rejects.toThrow('โหมดซ้อม');
    await expect(load().TeamShare.call('stock', 'a')).rejects.toThrow('ไม่รู้จักหน้านี้');
  });
});

describe('หน้าในแอปทีม', () => {
  it.each([['roster/index.html', 'roster'], ['shiftlog/index.html', 'shiftlog']])('%s เข้าด้วยบัญชีทีม ไม่ใช่ประตู WMS / ชีต', (f, page) => {
    const html = read(f);
    const head = html.slice(0, html.indexOf('</head>'));
    // ตัวกั้นอยู่ใน <head> ต่อจากค่าตั้ง + ตัวเชื่อมฐาน ปิดหน้าก่อนวาด
    expect(head).toMatch(new RegExp('team-config\\.js"></script>\\s*<script src="\\.\\./team/team-db\\.js"></script>\\s*<script src="\\.\\./team/team-gate\\.js" data-page="' + page + '">'));
    expect(html).not.toMatch(/wms-gate\.(js|css)|wms-shell\.js|data-wms-shell/);
    expect(html).toContain('<div data-team-bar></div>');
    expect(html).toContain('TeamSync.create({');
    expect(html).not.toMatch(/RosterSync\.create|rosterUrl|rosterToken/);
    expect(html).toContain("key:'wms:team:sync'");
    expect(html).toMatch(/<script src="(\.\.\/roster\/)?roster-sync\.js"><\/script>\s*<script src="\.\.\/team\/team-sync\.js">/);
  });

  it.each([['roster/hr.html', 'hr'], ['shiftlog/logis.html', 'logis']])('%s อ่านจากแอปทีมด้วยรหัส · ลิงก์เดิม #u=&k= ยังใช้ได้', (f, kind) => {
    const html = read(f);
    expect(html).toContain('<script src="../team/team-share.js"></script>');
    expect(html).toContain(`TeamShare.call('${kind}',c.code`);
    expect(html).not.toMatch(/wms-gas\.js|WmsGas|s-url|script\.google\.com\/\//);
    expect(html).toContain("new URLSearchParams(location.hash.slice(1)).get('k')");
  });

  it('ปุ่ม 🔗 เช็ครหัสกับฐานก่อนคัดลอกลิงก์ แบบ #k= (ไม่มี URL ชีตแล้ว)', () => {
    const roster = read('roster/index.html'), log = read('shiftlog/index.html');
    expect(roster).toContain("r.db.shareCheck('hr',code)");
    expect(roster).toContain("'hr.html')+TeamGate.q()+'#k='");
    expect(log).toContain("r.db.shareCheck('logis',code)");
    expect(log).toContain("'logis.html')+TeamGate.q()+'#k='");
  });

  it('แอปทีมพากลับหน้าที่มา (?next=) เฉพาะสองหน้านี้ · มีแท็บตั้งค่า ยกข้อมูล + รหัสหน้าคนนอก', () => {
    const html = read('team/index.html');
    expect(html).toContain('/[?&]next=(roster|shiftlog)(?:&|$)/');
    expect(html).toContain('id="t-setup"');
    expect(html).toContain("op: 'load', token: sh.token");
    expect(html).toContain('teamSync().importData(data');
    expect(html).toContain('db.shareSet(x.kind, code)');
    for (const f of ['team-config.js', 'team-db.js', '../wms-settings.js', '../wms-gas.js', '../roster/roster-sync.js', 'team-sync.js']) {
      expect(html).toContain(`<script src="${f}"></script>`);
    }
  });
});
