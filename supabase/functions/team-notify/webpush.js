// Web Push แบบไม่พึ่งไลบรารี — ใช้ WebCrypto อย่างเดียว (รันได้ทั้ง Deno บน Supabase และ Node ตอนทดสอบ) · ชุดเดียวกับแอปบ้านเรา
//   • เข้ารหัสข้อความ: RFC 8291 (aes128gcm) — เครื่องปลายทางเท่านั้นอ่านได้ ผู้ให้บริการส่ง (Google/Apple) อ่านไม่ได้
//   • ยืนยันตัวผู้ส่ง: RFC 8292 (VAPID, ES256)
// ทดสอบกับตัวอย่างใน RFC 8291: src/data/team-webpush.test.js
const te = new TextEncoder();
const P256 = { name: 'ECDH', namedCurve: 'P-256' };
const ES256 = { name: 'ECDSA', namedCurve: 'P-256' };

export function b64u(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function unb64u(str) {
  let s = String(str).replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

const cat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) { out.set(p, i); i += p.length; }
  return out;
};

async function hmac(key, data) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}

// HKDF แบบสั้น (ขอไม่เกิน 32 ไบต์ = บล็อกเดียว)
const hkdf = async (salt, ikm, info, len) => (await hmac(await hmac(salt, ikm), cat(info, new Uint8Array([1])))).slice(0, len);

// payload: string | Uint8Array · p256dh / auth: base64url จาก PushSubscription ของเครื่อง
// opt.asKeys / opt.salt ใช้ตอนทดสอบเท่านั้น (ปกติสุ่มใหม่ทุกข้อความ)
export async function encrypt(payload, p256dh, auth, opt = {}) {
  const ua = unb64u(p256dh);
  const secret = unb64u(auth);
  if (ua.length !== 65 || ua[0] !== 4) throw new Error('p256dh ไม่ถูกต้อง');
  if (secret.length !== 16) throw new Error('auth ไม่ถูกต้อง');
  const as = opt.asKeys || (await crypto.subtle.generateKey(P256, true, ['deriveBits']));
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', ua, P256, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const ikm = await hkdf(secret, ecdh, cat(te.encode('WebPush: info\0'), ua, asPub), 32);
  const salt = opt.salt || crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const data = typeof payload === 'string' ? te.encode(payload) : payload;
  if (data.length > 3800) throw new Error('ข้อความยาวเกิน');
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, cat(data, new Uint8Array([2]))));
  const head = new Uint8Array(21);
  head.set(salt, 0);
  new DataView(head.buffer).setUint32(16, 4096);
  head[20] = asPub.length;
  return cat(head, asPub, ct);
}

// กุญแจผู้ส่ง (สร้างครั้งเดียว เก็บในฐานข้อมูล) — publicKey ให้เครื่องใช้สมัครรับ
export async function makeVapidKeys() {
  const k = await crypto.subtle.generateKey(ES256, true, ['sign', 'verify']);
  return {
    publicKey: b64u(new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey))),
    privateJwk: await crypto.subtle.exportKey('jwk', k.privateKey),
  };
}

export async function vapidAuth(endpoint, vapid, now = Date.now()) {
  const enc = (o) => b64u(te.encode(JSON.stringify(o)));
  const unsigned = enc({ typ: 'JWT', alg: 'ES256' }) + '.' +
    enc({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: vapid.subject });
  const { d, x, y } = vapid.privateJwk;
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', d, x, y }, ES256, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, te.encode(unsigned)));
  return `vapid t=${unsigned}.${b64u(sig)}, k=${vapid.publicKey}`;
}

// ส่ง 1 เครื่อง — คืน Response ของผู้ให้บริการ (201 = ส่งแล้ว · 404/410 = เครื่องเลิกรับแล้ว)
export async function sendPush(sub, payload, vapid, opt = {}) {
  const body = await encrypt(typeof payload === 'string' ? payload : JSON.stringify(payload), sub.p256dh, sub.auth);
  return fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(opt.ttl ?? 86400),
      Urgency: opt.urgency || 'normal',
      Authorization: await vapidAuth(sub.endpoint, vapid),
    },
    body,
  });
}
