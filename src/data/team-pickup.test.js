/**
 * ส่งมอบด่วน — ตัวคิด (public/team/pickup/pickup.js) · ส่งของที่ค้างในเครื่อง · หน้าเว็บ · เมนู
 * ข้อมูลในเทสต์เป็นของสมมติทั้งหมด (เลขออเดอร์ ทะเบียน ชื่อ)
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (f) => fs.readFileSync(path.resolve(__dirname, '../../public', f), 'utf8');
await import('../../public/team/pickup/pickup.js');
await import('../../public/team/pickup/pickup-box.js');
await import('../../public/team/pickup/pickup-db.js');
const P = globalThis.TeamPickup;
const win = {};
new Function('window', read('wms-pick.js'))(win);
new Function('window', read('wms-shifts.js'))(win);
new Function('window', read('team/shiftlog/shiftlog.js'))(win);
const L = win.ShiftLog;

const ID = 'aaaaaaaa-1111-4111-8111-11111111111a';
const blob = (t) => new Blob([t], { type: 'image/jpeg' });
const shot = (t) => ({ blob: blob(t), w: 1280, h: 960, t: Date.UTC(2026, 11, 22, 7, 5) });
const full = (o = {}) => ({ id: ID, kind: 'app', app: 'Grab', appOther: '', orders: ['CR-90001'], boxes: 2, plate: '1กก 1234', link: '', plateOk: false,
  bad: false, badNote: '', shots: { car: shot('c'), boxes: shot('b'), load: shot('l') }, extra: [], ...o });

describe('เลขออเดอร์ — พิมพ์ / สแกน / วางข้อความ LINE', () => {
  const CHATS = ['ออเดอร์ cr-94576 ลูกค้าได้ 6FT', 'แจ้งค่ะ AA-928761\nสั่ง 5FT', 'โทร 081-2345678', 'ลูกค้าได้ของผิด',
    'ไรเดอร์มารับ CR-90001, CR-90002 และ wb-55501 ด่วนค่ะ', '(CR-12345)CR-12346', 'xCR-12345 ไม่ใช่', 'CR-123456789'];
  it('ตัวแรกตรงกับสมุดกะ (ShiftLog.errOrderId) ทุกข้อความ · เก็บทุกตัวไม่ซ้ำ', () => {
    for (const t of CHATS) expect(P.orderIds(t)[0] || '', t).toBe(L.errOrderId(t));
    expect(P.orderIds('ไรเดอร์มารับ CR-90001, cr-90001 CR-90002 และ wb-55501')).toEqual(['CR-90001', 'CR-90002', 'WB-55501']);
    expect(P.orderIds('โทร 081-2345678')).toEqual([]);
  });
  it('วางข้อความแชท: หยิบเฉพาะเลขออเดอร์ · ไม่เจอ = none · ซ้ำของเดิม = dup', () => {
    const r = P.addOrders(['CR-90001'], 'สวัสดีค่ะ ไรเดอร์ Lalamove มารับ\nCR-90001 + CR-90002 (2 กล่อง)\nโทร 081-2345678', true);
    expect(r).toEqual({ list: ['CR-90001', 'CR-90002'], added: ['CR-90002'], dup: ['CR-90001'], bad: [], none: false });
    expect(P.addOrders([], 'มารับของค่ะ', true)).toMatchObject({ list: [], none: true });
  });
  it('พิมพ์ / สแกน: คั่นเว้นวรรค จุลภาค ขึ้นบรรทัด · ตัวใหญ่ · รูปแบบผิดอยู่ใน bad · ไม่เกิน 30 เลข', () => {
    expect(P.addOrders([], ' cr-90001, CR-90002\nab ออเดอร์ 1234567', false))
      .toEqual({ list: ['CR-90001', 'CR-90002', '1234567'], added: ['CR-90001', 'CR-90002', '1234567'], dup: [], bad: ['AB', 'ออเดอร์'], none: false });
    const many = Array.from({ length: 30 }, (_, i) => 'CR-' + (10000 + i));
    expect(P.addOrders(many, 'CR-99999', false)).toMatchObject({ list: many, added: [], bad: ['CR-99999'] });
  });
});

describe('รูป — ย่อ · คุณภาพ · ตัวหนังสือบนรูป', () => {
  it('ด้านยาวไม่เกิน 1280 · รูปเล็กไม่ขยาย', () => {
    expect(P.fitSize(4000, 3000)).toEqual({ w: 1280, h: 960 });
    expect(P.fitSize(3000, 4000)).toEqual({ w: 960, h: 1280 });
    expect(P.fitSize(800, 600)).toEqual({ w: 800, h: 600 });
    expect(P.fitSize(0, 0)).toEqual({ w: 1, h: 1 });
  });
  it('ใหญ่เกิน 260 KB ลดคุณภาพทีละขั้น 0.7 → 0.6 → 0.5 แล้วหยุด', () => {
    expect(P.nextQuality(150 * 1024, 0.7)).toBe(null);
    expect(P.nextQuality(400 * 1024, 0.7)).toBe(0.6);
    expect(P.nextQuality(400 * 1024, 0.6)).toBe(0.5);
    expect(P.nextQuality(400 * 1024, 0.5)).toBe(null);
  });
  it('ตัวหนังสือบนรูป: เลขออเดอร์ (เกิน 3 ย่อ +n) · วันเวลา · ชื่อคนถ่าย', () => {
    const at = new Date(2026, 11, 22, 14, 5);
    expect(P.whenText(at)).toBe('22 ธ.ค. 69 14:05');
    expect(P.stampLines(['CR-1001', 'CR-1002'], at, 'เอ')).toEqual(['CR-1001 CR-1002', '22 ธ.ค. 69 14:05 · เอ']);
    expect(P.stampLines(['A-1001', 'A-1002', 'A-1003', 'A-1004', 'A-1005'], at, '')).toEqual(['A-1001 A-1002 A-1003 +2', '22 ธ.ค. 69 14:05']);
    expect(P.stampLines([], at, 'เอ')[0]).toBe('ยังไม่ใส่เลขออเดอร์');
    expect(P.whenText('ไม่ใช่วันที่')).toBe('');
  });
});

describe('ฟอร์ม — ขาดอะไร · ข้อมูลที่ส่ง · ข้อความรับรอง', () => {
  it('ฟอร์มว่าง: บอกทุกอย่างที่ขาด เรียงตามหน้าจอ', () => {
    expect(P.check({})).toEqual({ ok: false, miss: ['ประเภท', 'เลขออเดอร์', 'จำนวนกล่อง', 'รูปรถ', 'รูปกล่องทั้งหมด', 'รูปกล่องบนรถ'] });
    expect(P.check(full({ app: '' })).miss).toEqual(['แอปขนส่ง']);
    expect(P.check(full({ kind: 'self', app: '' })).ok).toBe(true);
    expect(P.check(full({ shots: { car: shot('c') } })).miss).toEqual(['รูปกล่องทั้งหมด', 'รูปกล่องบนรถ']);
    expect(P.check(full({ boxes: '' })).miss).toEqual(['จำนวนกล่อง']);
    expect(P.check(full({ boxes: 1000 })).miss).toEqual(['จำนวนกล่อง']);
    expect(P.check(full({ link: 'track.test/a' })).ok).toBe(true);   // ไม่มีช่องลิงก์แล้ว — ร่างเก่าที่ค้างลิงก์ไว้ไม่ติด
    expect(P.check(full())).toEqual({ ok: true, miss: [] });
  });
  it('ข้อมูลที่ส่ง: รูปเพิ่มเป็น x1… · ไม่ส่งลิงก์ (ร่างเก่ามีก็ไม่ส่ง) · ไม่ติ๊กกล่องมีปัญหา = ไม่เก็บหมายเหตุ · ผ่านกฎชุดเดียวกับฐาน', () => {
    const d = full({ app: 'อื่นๆ', appOther: '  รถรับจ้าง  ', extra: [shot('1'), shot('2')], badNote: 'ค้าง', plateOk: true });
    const p = P.payload(d, '  ไรเดอร์   สมมติ ', Date.UTC(2026, 11, 22, 7, 0));
    expect(p).toEqual({ id: ID, kind: 'app', app: 'รถรับจ้าง', orders: ['CR-90001'], boxes: 2, plate: '1กก 1234', link: '', plate_ok: null, bad: false,
      bad_note: '', receiver: 'ไรเดอร์ สมมติ', files: ['car.jpg', 'boxes.jpg', 'load.jpg', 'x1.jpg', 'x2.jpg', 'sign.png'], dev_at: '2026-12-22T07:00:00.000Z' });
    expect(P.clean(p, new Date(Date.UTC(2026, 11, 22, 7, 1)))).toMatchObject({ app: 'รถรับจ้าง', dev_at: '2026-12-22T07:00:00.000Z' });
    expect(P.clean(p, new Date(Date.UTC(2027, 1, 1))).dev_at).toBe(null);      // เวลาเครื่องเก่าเกิน 30 วัน = ไม่เชื่อ
    const q = P.payload(full({ kind: 'self', app: 'Grab', link: ' https://track.test/a ', plateOk: true, bad: true, badNote: ' บุบ ' }), 'ลูกค้า');
    expect(q).toMatchObject({ app: '', link: '', plate_ok: null, bad: true, bad_note: 'บุบ', receiver: 'ลูกค้า' });
    expect(() => P.clean({ ...q, receiver: ' ' })).toThrow('ใส่ชื่อผู้รับ');
  });
  it('ชื่อผู้รับไม่บังคับ: ไม่ใส่ = ไรเดอร์ <แอป> / ลูกค้ารับเอง · ใส่ = ตามนั้น (เว้นวรรคเดียว ไม่เกิน 60 ตัว)', () => {
    expect(P.receiverOf(full({ receiver: '' }))).toBe('ไรเดอร์ Grab');
    expect(P.receiverOf(full({ app: 'อื่นๆ', appOther: ' รถรับจ้าง ', receiver: '  ' }))).toBe('ไรเดอร์ รถรับจ้าง');
    expect(P.receiverOf(full({ kind: 'self', app: '', receiver: '' }))).toBe('ลูกค้ารับเอง');
    expect(P.receiverOf(full({ receiver: '  สมมติ   ใจดี ' }))).toBe('สมมติ ใจดี');
    expect(P.receiverOf(full({ receiver: 'ก'.repeat(70) }))).toHaveLength(60);
    const p = P.payload(full({ receiver: '' }), undefined, Date.UTC(2026, 11, 22, 7, 0));
    expect(p.receiver).toBe('ไรเดอร์ Grab');
    expect(() => P.clean(p, new Date(Date.UTC(2026, 11, 22, 7, 1)))).not.toThrow();
  });
  it('ข้อความที่ผู้รับเซ็น', () => {
    expect(P.statement(full({ orders: ['CR-90001', 'CR-90002'], boxes: 3 }))).toBe('รับสินค้า 3 กล่อง ออเดอร์ CR-90001, CR-90002 สภาพเรียบร้อย ครบตามจำนวน');
    expect(P.statement(full({ bad: true, badNote: 'มุมบุบ 1 กล่อง' }))).toBe('รับสินค้า 2 กล่อง ออเดอร์ CR-90001 ครบตามจำนวน · รับทราบว่ากล่องมีปัญหา: มุมบุบ 1 กล่อง');
    expect(P.statement({ boxes: 1, orders: ['CR-1'], bad: true, bad_note: '' })).toBe('รับสินค้า 1 กล่อง ออเดอร์ CR-1 ครบตามจำนวน · รับทราบว่ากล่องมีปัญหา');
  });
});

describe('รายการ — ค้น · ชิป', () => {
  const now = new Date(2026, 11, 22, 15, 0);
  const r = { orders: ['CR-90001', 'WB-55501'], plate: '1กก 1234', receiver: 'สมมติ ใจดี', by: 'เอ', app: 'Lalamove', kind: 'app',
    at: new Date(2026, 11, 22, 9, 0).toISOString(), up_ok: true, bad: false };
  it('ค้นเลขออเดอร์ (ไม่สนตัวเล็กใหญ่ / ขีด) ทะเบียน (ไม่สนเว้นวรรค) ชื่อ', () => {
    for (const q of ['cr-90001', 'wb55501', '1กก1234', '1กก 1234', 'ใจดี', 'เอ', 'lalamove', 'cr 90001', '']) expect(P.match(r, q), q).toBe(true);
    for (const q of ['CR-90009', 'กข', 'ลูกค้ารับเอง']) expect(P.match(r, q), q).toBe(false);
    expect(P.match({ ...r, kind: 'self', app: '' }, 'ลูกค้ารับเอง')).toBe(true);
  });
  it('ชิป: วันนี้ · 7 วัน · กล่องบุบ · ยังไม่ขึ้นครบ', () => {
    const old = { ...r, at: new Date(2026, 11, 10).toISOString() };
    expect([P.chipOf(r, 'today', now), P.chipOf(old, 'today', now), P.chipOf(r, 'week', now), P.chipOf(old, 'week', now)]).toEqual([true, false, true, false]);
    expect(P.chipOf({ ...r, bad: true }, 'bad', now)).toBe(true);
    expect([P.chipOf(r, 'wait', now), P.chipOf({ ...r, up_ok: false }, 'wait', now), P.chipOf({ ...r, local: true }, 'wait', now),
      P.chipOf({ ...r, up_ok: false, gone_at: 'x' }, 'wait', now)]).toEqual([false, true, true, false]);
    expect(P.chipOf(old, 'all', now)).toBe(true);
    expect(P.expired({ at: new Date(Date.now() - 366 * 86400000).toISOString() })).toBe(true);
    expect(P.expired({ at: new Date().toISOString() })).toBe(false);
  });
});

describe('เน็ตอ่อน — ส่งของที่ค้างในเครื่องขึ้นต่อจากจุดที่หลุด', () => {
  /** ฐานปลอม: นับว่าเรียกอะไรกี่ครั้ง · สั่งให้หลุดได้ */
  function fakeApi() {
    const S = { saves: 0, files: new Map(), down: new Set(), lose: new Set(), calls: [] };
    return {
      S,
      async save(p) { S.calls.push('save'); if (S.down.has('save')) throw P.fail('ไม่มีเน็ต'); S.saves++; return { ...p, at: '2026-12-22T07:00:00Z', by: 'เอ' }; },
      async upload(id, n, b) { S.calls.push(n); if (S.down.has(n)) throw P.fail('ไม่มีเน็ต'); if (!S.lose.has(n)) S.files.set(id + '/' + n, b); return true; },
      async upDone(id) {
        const miss = ['car.jpg', 'boxes.jpg', 'load.jpg', 'sign.png'].filter((n) => !S.files.has(id + '/' + n)).sort();
        return { ok: !miss.length, missing: miss };
      },
    };
  }
  const item = () => ({ id: ID, uid: 'u', mode: 'live', p: { id: ID, files: ['car.jpg', 'boxes.jpg', 'load.jpg', 'sign.png'] },
    blobs: { 'car.jpg': blob('c'), 'boxes.jpg': blob('b'), 'load.jpg': blob('l'), 'sign.png': blob('s') }, done: [], saved: false, rec: null });

  it('หลุดกลางทาง → ครั้งต่อไปไม่บันทึกซ้ำ ไม่ส่งรูปที่ขึ้นแล้วซ้ำ · ครบแล้วลบออกจากเครื่อง', async () => {
    const api = fakeApi(), box = globalThis.PickupBox.memBox(), it1 = item();
    await box.outPut(it1);
    api.S.down.add('load.jpg');
    await expect(P.syncOne(it1, api, box)).rejects.toThrow('ไม่มีเน็ต');
    expect(it1).toMatchObject({ saved: true, done: ['car.jpg', 'boxes.jpg'] });
    expect((await box.outAll())[0].done).toEqual(['car.jpg', 'boxes.jpg']);   // จำทุกขั้นในเครื่อง
    api.S.down.clear(); api.S.calls.length = 0;
    expect(await P.syncOne(it1, api, box)).toMatchObject({ id: ID, by: 'เอ' });
    expect(api.S.calls).toEqual(['load.jpg', 'sign.png']);
    expect(api.S.saves).toBe(1);
    expect(await box.outAll()).toEqual([]);
  });
  it('ฐานบอกรูปไม่ครบ → เอาออกจากที่ส่งแล้ว ส่งใหม่รอบหน้า · syncAll ไม่ throw นับที่เหลือ', async () => {
    const api = fakeApi(), box = globalThis.PickupBox.memBox(), it1 = item();
    await box.outPut(it1);
    api.S.lose.add('sign.png');
    const r = await P.syncAll([it1], api, box);
    expect(r).toEqual({ sent: [], left: 1, err: 'รูปยังขึ้นไม่ครบ (sign.png) — จะส่งใหม่' });
    expect(it1).toMatchObject({ done: ['car.jpg', 'boxes.jpg', 'load.jpg'], tries: 1, err: 'รูปยังขึ้นไม่ครบ (sign.png) — จะส่งใหม่' });
    api.S.lose.clear(); api.S.calls.length = 0;
    const r2 = await P.syncAll([it1], api, box);
    expect(r2.sent).toHaveLength(1);
    expect(api.S.calls).toEqual(['sign.png']);
    expect(await box.outAll()).toEqual([]);
  });
  it('รูปหายจากเครื่อง = บอกชัด ไม่ค้างเงียบ', async () => {
    const api = fakeApi(), box = globalThis.PickupBox.memBox(), it1 = item();
    delete it1.blobs['boxes.jpg'];
    await expect(P.syncOne(it1, api, box)).rejects.toThrow('ไม่พบรูป boxes.jpg ในเครื่องนี้');
  });
  it('ลบรูปอายุครบปี: ลบไฟล์ผ่าน Storage ก่อน แล้วค่อยบอกฐาน', async () => {
    const calls = [];
    const api = {
      async due() { return [{ id: 'a', files: ['car.jpg', 'sign.png'] }, { id: 'b', files: ['car.jpg'] }]; },
      async remove(paths) { calls.push(['remove', paths]); return paths.length; },
      async gone(id) { calls.push(['gone', id]); return {}; },
    };
    expect(await P.purge(api)).toBe(2);
    expect(calls).toEqual([['remove', ['a/car.jpg', 'a/sign.png']], ['gone', 'a'], ['remove', ['b/car.jpg']], ['gone', 'b']]);
  });
});

describe('ที่เก็บในเครื่อง (PickupBox แบบหน่วยความจำ)', () => {
  it('ของค้าง · ร่าง · รูป · ล้าง', async () => {
    const box = globalThis.PickupBox.memBox();
    expect(box.mem).toBe(true);
    await box.outPut({ id: 'x', n: 1 }); await box.outPut({ id: 'x', n: 2 }); await box.outPut({ id: 'y', n: 3 });
    expect((await box.outAll()).map((i) => i.n).sort()).toEqual([2, 3]);
    await box.outDel('x');
    await box.draftPut('d:demo:u', { a: 1 });
    expect(await box.draftGet('d:demo:u')).toEqual({ a: 1 });
    await box.files.put('p/car.jpg', blob('c'));
    expect(await box.files.keys()).toEqual(['p/car.jpg']);
    await box.wipe();
    expect([await box.outAll(), await box.draftGet('d:demo:u'), await box.files.keys()]).toEqual([[], undefined, []]);
  });
});

describe('หน้าส่งมอบด่วน (team/pickup/index.html)', () => {
  const html = read('team/pickup/index.html');
  it('โหลดสคริปต์ตามลำดับ · ประตูแอปทีม data-page="pickup" · โหมดมืด · ไอคอนแอปทีม', () => {
    const src = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
    expect(src).toEqual(['../team-shell.js', '../team-config.js', '../team-db.js', '../team-gate.js', '../team-art.js', '../team-tasks.js', '../team-ui.js',
      'pickup.js', 'pickup-db.js', 'pickup-box.js', 'pickup-draw.js']);
    expect(html).toContain('<script src="../team-gate.js" data-page="pickup"></script>');
    expect(html).toContain('<link rel="stylesheet" href="../team-dark.css">');
    expect(html).toContain('<div class="pk-main" role="main" data-main>');
  });
  it('รูปถ่ายจากกล้องเท่านั้น (ไม่เปิดคลังรูป ไม่เลือกหลายรูป)', () => {
    const inputs = html.match(/<input type="file"[^>]*>/g);
    expect(inputs.length).toBe(2);       // ช่องรูปบังคับ (วาดซ้ำ 3 ช่อง) + รูปเพิ่ม
    for (const i of inputs) {
      expect(i).toContain('accept="image/*" capture="environment"');
      expect(i).not.toContain('multiple');
    }
  });
  it('ปุ่มหลัก · ขั้นตอน · ข้อความที่คนเห็น', () => {
    for (const t of ['＋ ส่งมอบใหม่', 'ค้นเลขออเดอร์ ทะเบียน หรือชื่อ', '🛵', 'แอปขนส่ง', '🚶', 'ลูกค้ารับเอง', 'ให้ผู้รับเซ็น →', '✓ บันทึกส่งมอบ',
      '>ล้าง<', '📤 แชร์เข้า LINE', '📋 คัดลอกรูป', '⬇ โหลดรูป', 'ส่ง LINE หรือไม่ส่งก็ได้', '⚠ กล่องมีปัญหา', 'รถ / ผู้รับ', 'ไม่รู้ชื่อ เว้นไว้ได้',
      '📷 สแกน', '⏳ ยังไม่ส่งขึ้น', 'ลบรูปแล้ว (ครบ 1 ปี)', 'กล่องบุบ', 'ยังขาด: ']) expect(html, t).toContain(t);
    expect(html).toContain("var SCAN_LIB = 'https://cdn.jsdelivr.net/npm/barcode-detector@3.2.3/dist/es/ponyfill.js';");
    // ไม่มีช่องลิงก์ติดตาม (คนกดเรียกรถไม่ใช่ Outbound) · หน้าเซ็นไม่ให้ผู้รับพิมพ์ชื่อ — เซ็นอย่างเดียว
    for (const t of ['id="f-link"', 'id="s-name"', 'ทะเบียนตรงกับลิงก์แล้ว', "fieldErr('#s-name'"]) expect(html, t).not.toContain(t);
    expect(html).toContain('T.receiverOf(D)');
    expect(html).toContain("show('new'); renderForm(); ordMsg('');");   // ข้อความ ✓ เพิ่ม … ของรายการก่อนไม่ค้างในฟอร์มใหม่
  });
  it('รูปตัวอย่างของแต่ละช่องถ่าย มีไฟล์จริงและอยู่ใน NAMES · โหลดไม่ได้ = emoji เดิม · รูปที่ถ่ายจริงเต็มช่องเท่านั้น', () => {
    const names = read('team/team-art.js');
    for (const n of [...P.SLOTS.map((s) => 'pk-' + s.k), 'pk-rider', 'pk-self', 'pk-sign', 'ic-pickup']) {
      expect(fs.existsSync(path.resolve(__dirname, '../../public/team/art', n + '.webp')), n).toBe(true);
      expect(names, n).toContain("'" + n + "'");
    }
    expect(html).toContain("pic('pk-' + s.k, '', 'em') + pic('btn-camera', '📷', 'cam')");
    expect(html).toContain('data-e="🛵" onerror="this.replaceWith(this.dataset.e)"');
    expect(html).toContain('.shot>img{position:absolute;');   // รูปตัวอย่างข้างใน .em ต้องไม่ถูกยืดเต็มช่อง
  });
  it('ไม่มีกุญแจลับ · คนดูอย่างเดียวสร้างรายการไม่ได้ · เก็บในเครื่องก่อนส่ง', () => {
    expect(html).not.toMatch(/service_role|sb_secret|eyJhbGci/);
    expect(html).toContain("function canWrite() { return role === 'head' || role === 'lead' || role === 'staff'; }");
    expect(html).toContain("if (!canWrite()) { location.replace('#'); return; }");
    expect(html.indexOf('await box.outPut(item);')).toBeLessThan(html.indexOf('var rec = await T.syncOne(item, api, box);'));
  });
});

describe('เมนูแอปทีม', () => {
  const shell = read('team/team-shell.js');
  it('ส่งมอบด่วนอยู่ในเมนู (หน้าจอใหญ่ + แผ่นเมนูบนมือถือ) ไม่แย่งแท็บล่าง', () => {
    expect(shell).toContain("{ id: 'pickup', label: 'ส่งมอบด่วน', icon: 'truck', page: 'pickup/', tip: 'ไรเดอร์แอป / ลูกค้ามารับ · รูป 3 ใบ · ผู้รับเซ็น' }");
    expect(shell).toMatch(/\n {4}truck: '<path /);
    expect(shell).toContain("var TABS = [item('home'), item('shiftlog')];");
    expect(shell.indexOf("{ id: 'shiftlog'")).toBeLessThan(shell.indexOf("{ id: 'pickup'"));
    expect(shell).toContain("var DAILY = ['pickup',");
  });
});

describe('เตือนเลขออเดอร์ที่เคยส่งมอบแล้ว (seenBefore)', () => {
  const recs = [
    { id: 'r1', kind: 'app', app: 'Grab', orders: ['CR-90001', 'CR-90002'], at: '2026-12-20T03:00:00Z', by: 'มด' },
    { id: 'r2', kind: 'self', app: '', orders: ['CR-90001'], at: '2026-12-22T09:30:00Z', by: 'บอล' },
    { id: 'L1', kind: 'app', app: 'Lalamove', orders: ['cr-90003'], at: null, dev_at: '2026-12-23T01:00:00Z', by: 'ฉัน', local: true },
    { id: ID, kind: 'app', app: 'Grab', orders: ['CR-90009'], at: '2026-12-23T02:00:00Z', by: 'ฉัน' },
  ];
  it('ครั้งล่าสุดของแต่ละเลข · ตามลำดับในฟอร์ม · ไม่สนตัวเล็กใหญ่ · ของที่ค้างในเครื่องก็นับ', () => {
    expect(P.seenBefore(['CR-90003', 'cr-90001', 'CR-77777', 'CR-90002'], recs, 'new')).toEqual([
      { o: 'CR-90003', id: 'L1', at: '2026-12-23T01:00:00Z', type: 'Lalamove', by: 'ฉัน' },
      { o: 'CR-90001', id: 'r2', at: '2026-12-22T09:30:00Z', type: 'ลูกค้ารับเอง', by: 'บอล' },
      { o: 'CR-90002', id: 'r1', at: '2026-12-20T03:00:00Z', type: 'Grab', by: 'มด' },
    ]);
  });
  it('ไม่นับรายการของฟอร์มนี้เอง · ไม่มีรายการ / ไม่มีเลข = ว่าง', () => {
    expect(P.seenBefore(['CR-90009'], recs, ID)).toEqual([]);
    expect(P.seenBefore(['CR-90001'], [], 'x')).toEqual([]);
    expect(P.seenBefore([], recs, 'x')).toEqual([]);
    expect(P.seenBefore(undefined, undefined, 'x')).toEqual([]);
  });
  it('หน้าฟอร์ม: ชิปส้ม + กล่องเตือน (ไม่ห้ามบันทึก) · สั่นตอนสแกนเจอเลขซ้ำ · รายการมาทีหลังก็เตือนทัน', () => {
    const html = read('team/pickup/index.html');
    expect(html).toContain('<div id="f-seen" class="seen" hidden></div>');
    expect(html).toContain('SEEN = D ? T.seenBefore(D.orders, allRows(), D.id) : [];');
    expect(html).toContain("'<b>⚠ เคยส่งมอบไปแล้ว ' + SEEN.length + ' เลข</b>'");
    expect(html).toContain('navigator.vibrate([90, 60, 90])');
    expect(html).toContain("r.seen.length ? '⚠ ' + r.seen[0].o + ' เคยส่งมอบแล้ว '");
    expect(html).toContain("if ($('v-new').classList.contains('on') && D) { renderOrders(); renderMiss(); }");
    // เตือนอย่างเดียว — ปุ่มไปหน้าเซ็นยังขึ้นกับ check() เท่านั้น
    expect(html).toContain("$('f-go').setAttribute('aria-disabled', String(!c.ok));");
    expect(html).toContain("if (h === 'wait') UI.chip = 'wait';");
  });
});

describe('รูปยังไม่ครบ — ตัวกรองที่หน้าวันนี้ใช้ (PickupDB.waitOf / ptsOf)', () => {
  const D = globalThis.PickupDB, now = Date.parse('2026-12-24T10:00:00Z');
  const r = (id, at, o = {}) => ({ id, at, by: 'acc-' + id, acc: '', orders: ['CR-' + id.replace(/\D/g, '').padStart(5, '1')], up_ok: false, gone_at: null, ...o });
  it('รูปไม่ครบ เกิน 15 นาที ไม่เกิน 30 วัน · ยังไม่ลบรูป · เก่าก่อน', () => {
    const rows = [
      r('a1', '2026-12-24T09:50:00Z'),                          // 10 นาที — กำลังส่งอยู่
      r('a2', '2026-12-24T09:40:00Z', { acc: 'นายบอล สมมติ' }),
      r('a3', '2026-12-10T08:00:00Z'),
      r('a4', '2026-11-20T08:00:00Z'),                          // เกิน 30 วัน — ฐานไม่รับรูปแล้ว
      r('a5', '2026-12-20T08:00:00Z', { up_ok: true, acc: 'นายบอล สมมติ' }),
      r('a6', '2026-12-20T08:00:00Z', { gone_at: '2026-12-21T00:00:00Z' }),
    ];
    expect(D.waitOf(rows, now).map((x) => x.id)).toEqual(['a3', 'a2']);
    expect(D.waitOf(rows, now)[1]).toEqual({ id: 'a2', at: '2026-12-24T09:40:00Z', by: 'acc-a2', acc: 'นายบอล สมมติ', ord: 'CR-11112' });
    expect(D.ptsOf(rows).map((x) => x.id)).toEqual(['a5']);
    expect(D.waitOf(null, now)).toEqual([]);
    expect([D.WAIT_MIN, D.UP_DAYS]).toEqual([15, 30]);
  });
  it('waitRows / ptsRows / exportRows มีทั้งโหมดซ้อมและของจริง', () => {
    for (const api of [D.mem({}, null, null), D.supa({})]) for (const k of ['waitRows', 'ptsRows', 'exportRows']) expect(typeof api[k], k).toBe('function');
  });
});
