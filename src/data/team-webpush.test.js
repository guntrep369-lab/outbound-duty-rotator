// ตัวส่งเตือนของแอปทีม (supabase/functions/team-notify/webpush.js): เข้ารหัสตรงตัวอย่าง RFC 8291 + ลายเซ็น VAPID ถูก
import { describe, it, expect } from 'vitest';
import { createPublicKey, verify } from 'node:crypto';
import { encrypt, makeVapidKeys, vapidAuth, b64u, unb64u } from '../../supabase/functions/team-notify/webpush.js';

const P256 = { name: 'ECDH', namedCurve: 'P-256' };

describe('Web Push ของตัวส่งเตือน', () => {
  it('เข้ารหัสได้ตรงตัวอย่างใน RFC 8291 ทุกไบต์', async () => {
    const asPub = unb64u('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8');
    const jwk = { kty: 'EC', crv: 'P-256', d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', x: b64u(asPub.slice(1, 33)), y: b64u(asPub.slice(33)) };
    const asKeys = {
      publicKey: await crypto.subtle.importKey('raw', asPub, P256, true, []),
      privateKey: await crypto.subtle.importKey('jwk', jwk, P256, false, ['deriveBits']),
    };
    const body = await encrypt('When I grow up, I want to be a watermelon',
      'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
      'BTBZMqHH6r4Tts7J_aSIgg', { asKeys, salt: unb64u('DGv6ra1nlYgDCS1FRnbzlw') });
    expect(b64u(body)).toBe(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml' +
      'mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT' +
      'pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
    await expect(encrypt('x', 'AAAA', 'BTBZMqHH6r4Tts7J_aSIgg')).rejects.toThrow(/p256dh/);
  });

  it('ลายเซ็น VAPID ตรวจผ่านด้วยกุญแจสาธารณะ · aud = ต้นทางของผู้ให้บริการ', async () => {
    const v = { ...(await makeVapidKeys()), subject: 'https://guntrep369-lab.github.io/outbound-duty-rotator/team/' };
    const raw = unb64u(v.publicKey);
    expect(raw.length).toBe(65);
    const now = Date.UTC(2026, 11, 18, 3, 0, 0);
    const h = await vapidAuth('https://fcm.googleapis.com/fcm/send/abc:def', v, now);
    const m = h.match(/^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/);
    expect(m).toBeTruthy();
    expect(m[4]).toBe(v.publicKey);
    expect(JSON.parse(Buffer.from(unb64u(m[2])).toString())).toEqual({ aud: 'https://fcm.googleapis.com', exp: now / 1000 + 12 * 3600, sub: v.subject });
    const pub = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: b64u(raw.slice(1, 33)), y: b64u(raw.slice(33)) }, format: 'jwk' });
    expect(verify('sha256', Buffer.from(m[1] + '.' + m[2]), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(unb64u(m[3])))).toBe(true);
  });
});
