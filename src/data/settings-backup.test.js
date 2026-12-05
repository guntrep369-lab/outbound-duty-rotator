import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Tests for the backup split in public/wms-settings.js.
 *
 * One file used to carry both the Apps Script URLs and the product catalogue,
 * so passing a colleague the product names to set up their forms also handed
 * over read access to every order — customer names, addresses, phone numbers —
 * and write access to the transport store. Two files, split by what leaking
 * them costs.
 *
 * The case that matters most is the quiet one: restoring the shareable file
 * must not remove the keys already on the machine.
 */
const SRC = fs.readFileSync(path.resolve(__dirname, '../../public/wms-settings.js'), 'utf8');

let S, store;
const FULL = {
  'orderapp_order_gas_url': 'https://order/exec',
  'orderapp_gas_url': 'https://stock/exec',
  'wms:transport:url': 'https://transport/exec',
  'wms:transport:token': 'secret-token',
  'wms:users': '[{"name":"กัน","code":"1111"}]',
  'wms:wh:sku': '{"items":[{"sku":"A"}],"pairs":[]}',
  'wms:sku:names': '{"names":{"A":"ก"}}',
  'wms:transport:logo': 'data:image/png;base64,xx',
  'wms:me': 'กัน',
};

beforeEach(() => {
  store = new Map(Object.entries(FULL));
  const local = {
    get length() { return store.size; },
    key: (i) => [...store.keys()][i],
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const win = {};
  new Function('window', 'localStorage', 'console', SRC)(win, local, { warn: () => {} });
  S = win.WmsSettings;
});

describe('แยกไฟล์ตามสิ่งที่หลุดแล้วเสียหายต่างกัน', () => {
  it('ไฟล์กุญแจมี URL กับรหัส · รายชื่อผู้ใช้ของหน้าเข้าระบบเดิม (wms:users) ไม่ติดไปแล้ว', () => {
    expect(Object.keys(S.exportAll('key').data).sort()).toEqual([
      'orderapp_gas_url', 'orderapp_order_gas_url',
      'wms:transport:token', 'wms:transport:url',
    ]);
  });

  it('ไฟล์ข้อมูลมีแค่รายชื่อสินค้า คู่รหัส และโลโก้', () => {
    expect(Object.keys(S.exportAll('data').data).sort())
      .toEqual(['wms:sku:names', 'wms:transport:logo', 'wms:wh:sku']);
  });

  it('ไฟล์ที่ตั้งใจส่งต่อ ต้องไม่มีอะไรที่เป็นกุญแจติดไปเลย', () => {
    const text = JSON.stringify(S.exportAll('data'));
    for (const secret of ['/exec', 'secret-token', '1111']) {
      expect(text).not.toContain(secret);
    }
    expect(S.describe(S.exportAll('data').data).hasKeys).toBe(false);
    expect(S.describe(S.exportAll('key').data).hasKeys).toBe(true);
  });

  it('คีย์ที่ไม่รู้จักถูกนับเป็นกุญแจไว้ก่อน ไม่หลุดไปอยู่ไฟล์ที่ส่งต่อได้', () => {
    // เดาผิดข้างเดียวแปลว่ากุญแจไปโผล่ในไฟล์ที่คนตั้งใจส่งให้คนอื่น
    expect(S.kindOf('wms:ของใหม่ที่ยังไม่มีใครคิดถึง')).toBe('key');
    store.set('wms:something-new', 'x');
    expect(Object.keys(S.exportAll('data').data)).not.toContain('wms:something-new');
    expect(Object.keys(S.exportAll('key').data)).toContain('wms:something-new');
  });

  it('ทั้งสองไฟล์ยังเคารพ SKIP — ไม่มีข้อมูลของวันหรือชื่อคนที่นั่งเครื่อง', () => {
    for (const kind of ['key', 'data']) {
      expect(Object.keys(S.exportAll(kind).data)).not.toContain('wms:me');
    }
  });

  it('ของแอปทีม (wms:team:*) ไม่ติดไปในไฟล์สำรอง WMS และไม่ถูกกู้ทับ — เป็นแอปแยก ข้อมูลอยู่บน Supabase', () => {
    store.set('wms:team:me', '{"uid":"u1","role":"head"}');
    store.set('wms:team:sync', '{"rev":3}');
    store.set('wms:team:roster', '{"employees":[]}');
    for (const kind of ['key', 'data', undefined]) {
      expect(Object.keys(S.exportAll(kind).data).filter((k) => k.startsWith('wms:team:'))).toEqual([]);
    }
    const file = S.exportAll();
    file.data['wms:team:me'] = '{"uid":"someone-else","role":"head"}';
    S.importAll(file);
    expect(store.get('wms:team:me')).toBe('{"uid":"u1","role":"head"}');
    for (const k of ['wms:team:me', 'wms:team:sync', 'wms:team:roster']) store.delete(k);
  });

  it('ไฟล์บอกชนิดตัวเอง และไม่ระบุชนิด = ไฟล์รวมแบบเดิม', () => {
    expect(S.exportAll('key').part).toBe('key');
    expect(S.exportAll('data').part).toBe('data');
    expect(S.exportAll().part).toBe('all');
    expect(Object.keys(S.exportAll().data)).toHaveLength(7);
  });
});

describe('กู้คืน', () => {
  it('กู้ไฟล์ข้อมูล แล้วกุญแจในเครื่องต้องอยู่ครบ', () => {
    const data = S.exportAll('data');
    store.set('wms:sku:names', '{"names":{"Z":"ของเก่า"}}');
    expect(S.importAll(data).ok).toBe(true);
    expect(store.get('orderapp_order_gas_url')).toBe('https://order/exec');
    expect(store.get('wms:users')).toContain('1111');
    expect(store.get('wms:sku:names')).toContain('"A"');
  });

  it('กู้ไฟล์กุญแจ แล้วรายชื่อสินค้าในเครื่องต้องอยู่ครบ', () => {
    const key = S.exportAll('key');
    store.set('wms:wh:sku', '{"items":[{"sku":"ของเดิม"}]}');
    expect(S.importAll(key).ok).toBe(true);
    expect(store.get('wms:wh:sku')).toContain('ของเดิม');
  });

  it('ไฟล์รวมแบบเดิมที่ไม่มี part ยังกู้ได้ — ของที่ทุกคนเก็บไว้ต้องไม่ใช้ไม่ได้', () => {
    const old = { app: 'WMS Management by gun', kind: 'settings-backup', at: 1,
                  data: { 'orderapp_gas_url': 'https://old/exec' } };
    expect(S.importAll(old).ok).toBe(true);
    expect(store.get('orderapp_gas_url')).toBe('https://old/exec');
  });

  it('ไฟล์กุญแจเก่าที่มีรายชื่อผู้ใช้ / ชื่อที่เข้าระบบ กู้ได้ แต่สองอย่างนั้นไม่ถูกเขียนกลับ', () => {
    store.delete('wms:users');
    const old = { app: 'WMS Management by gun', kind: 'settings-backup', part: 'key', at: 1,
                  data: { 'orderapp_gas_url': 'https://old/exec', 'wms:users': '[{"name":"คนเอ","hash":"x"}]',
                          'wms:session': '{"name":"คนเอ"}' } };
    expect(S.importAll(old)).toEqual({ ok: true, written: 1 });
    expect(store.get('orderapp_gas_url')).toBe('https://old/exec');
    expect(store.has('wms:users')).toBe(false);
    expect(store.has('wms:session')).toBe(false);
  });

  it('ไฟล์อื่นที่ไม่ใช่ของระบบ ต้องปฏิเสธ', () => {
    expect(S.importAll({ kind: 'อะไรก็ไม่รู้', data: {} }).ok).toBe(false);
    expect(S.importAll(null).ok).toBe(false);
  });
});

describe('ชื่อจากหน้าเข้าระบบเดิม → ชื่อคุณ (ยกให้ครั้งเดียว)', () => {
  /** เปิดหน้าใหม่บนเครื่องที่มีค่าตามนี้ */
  function boot(entries) {
    const m = new Map(Object.entries(entries));
    const local = {
      get length() { return m.size; },
      key: (i) => [...m.keys()][i],
      getItem: (k) => (m.has(k) ? m.get(k) : null),
      setItem: (k, v) => m.set(k, String(v)),
      removeItem: (k) => m.delete(k),
    };
    const win = {};
    new Function('window', 'localStorage', 'console', SRC)(win, local, { warn: () => {} });
    return { m, S: win.WmsSettings };
  }

  it('เคยเข้าระบบ ไม่เคยกรอกชื่อคุณ → ได้ชื่อที่เข้าระบบ และ wms:session ถูกลบ', () => {
    const { m, S: s } = boot({ 'wms:session': JSON.stringify({ name: '  สมมติ  ', at: 1 }) });
    expect(s.me()).toBe('สมมติ');
    expect(m.has('wms:session')).toBe(false);
  });

  it('มีชื่อคุณอยู่แล้ว → ไม่ทับ แต่ลบ wms:session ทิ้ง', () => {
    const { m, S: s } = boot({ 'wms:me': 'คนบี', 'wms:session': JSON.stringify({ name: 'คนเอ' }) });
    expect(s.me()).toBe('คนบี');
    expect(m.has('wms:session')).toBe(false);
  });

  it('ยกแค่ครั้งเดียว: ลบชื่อคุณเองแล้วเปิดหน้าใหม่ ชื่อเก่าไม่กลับมา', () => {
    const first = boot({ 'wms:session': JSON.stringify({ name: 'คนเอ' }) });
    first.S.setMe('');
    const again = boot(Object.fromEntries(first.m));
    expect(again.S.me()).toBe('');
  });

  it('ค่าเสียหรือไม่มีชื่อ → ชื่อคุณว่างไว้ให้กรอกเอง ไม่ล้ม · ชื่อยาวตัดที่ 60 ตัว', () => {
    for (const raw of ['{เสีย', 'null', '{"at":1}', '{"name":""}']) {
      const { m, S: s } = boot({ 'wms:session': raw });
      expect(s.me(), raw).toBe('');
      expect(m.has('wms:session'), raw).toBe(false);
    }
    expect(boot({ 'wms:session': JSON.stringify({ name: 'ก'.repeat(80) }) }).S.me()).toHaveLength(60);
  });

  it('เครื่องที่ไม่เคยมีหน้าเข้าระบบ ไม่มีอะไรเปลี่ยน', () => {
    const { m, S: s } = boot({ 'wms:me': 'คนซี' });
    expect(s.me()).toBe('คนซี');
    expect([...m.keys()]).toEqual(['wms:me']);
  });
});
