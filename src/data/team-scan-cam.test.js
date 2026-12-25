/** public/team/scan/scan-cam.js — การลบคลิปเก่า และชื่อไฟล์ (ส่วนอัดภาพลองในเบราว์เซอร์) */
import { describe, it, expect } from 'vitest';
import '../../public/team/scan/scan-core.js';
import '../../public/team/scan/scan-cam.js';

const S = globalThis.ScanCam;
/** โฟลเดอร์จำลองหน้าตาเดียวกับ File System Access */
function folder(tree) {
  return { kind: 'directory', tree,
    entries: async function* () { for (const k of Object.keys(tree)) yield [k, typeof tree[k] === 'object' ? folder(tree[k]) : { kind: 'file' }]; },
    removeEntry: async (k) => { if (typeof tree[k] === 'object' && Object.keys(tree[k]).length) throw new Error('not empty'); delete tree[k]; } };
}

describe('ลบคลิปเก่า', () => {
  it('ลบเฉพาะไฟล์ของเราในโฟลเดอร์วันที่ที่เก่ากว่ากำหนด · ของอื่นอยู่ครบ', async () => {
    const t = {
      '2026-10-01': { 'SC_TEST0001_101500_1.webm': 1, 'SC_TEST0001_101500_1.webm.crswap': 1 },
      '2026-10-02': { 'SC_A-1_101500_2.mp4': 1, 'รูปครอบครัว.jpg': 1, 'SC_x.webm': 1, sub: { 'SC_A_101500_1.webm': 1 } },
      '2026-12-01': { 'SC_NEW_101500_1.webm': 1 }, 'งานอื่น': { 'SC_B_101500_1.webm': 1 }, '2026-1-1': { 'SC_C_101500_1.webm': 1 }, 'SC_D_101500_1.webm': 1, '2026-09-01': 1,
    };
    expect(await S.sweep(folder(t), '2026-10-26')).toBe(3);
    expect(t).toEqual({ '2026-10-02': { 'รูปครอบครัว.jpg': 1, 'SC_x.webm': 1, sub: { 'SC_A_101500_1.webm': 1 } }, '2026-12-01': { 'SC_NEW_101500_1.webm': 1 }, 'งานอื่น': { 'SC_B_101500_1.webm': 1 }, '2026-1-1': { 'SC_C_101500_1.webm': 1 }, 'SC_D_101500_1.webm': 1, '2026-09-01': 1 });
  });
});

it('ชื่อไฟล์ตรงกับแบบที่ตัวลบรู้จักเสมอ แม้เลขใบมีตัวแปลก', () => {
  const t = new Date(2026, 11, 25, 9, 5, 7).getTime();
  expect(S.fileName('SO-9004/1', t, 2, 'mp4')).toBe('SC_SO-9004-1_090507_2.mp4');
  for (const c of ['../../x', 'ใบไทย', 'a'.repeat(90), 'A B*C?', '']) expect(S.fileName(c, t, 1, 'webm'), c).toMatch(S.NAME);
});
it('ที่ว่างที่ต้องมี: 720p วันละ 100 ใบ 60 วัน ราว 45 GB', () => { const r = S.room(720, 100, 60); expect(Math.round(r.all)).toBe(45); expect(r.day).toBeCloseTo(0.75, 2); });
