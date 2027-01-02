/**
 * @file team-push.js — เปิด / ปิดรับเตือน (Web Push) ในเครื่องนี้ ใช้ทั้งหน้าเตือนบนมือถือและหน้าตั้งค่า
 *
 * หน้าที่เรียกอยู่ในโฟลเดอร์ย่อยของแอปทีม (team/<หน้า>/) · โหลดต่อจาก team-remind.js
 * TeamPush.create(api ของ TeamRemind, โหมดซ้อมไหม) → {on(), off(), save(การสมัคร)} — ไม่ได้ = โยนข้อความไทยบอกวิธีแก้
 */
(function (G) {
  'use strict';

  function swReady() {
    return G.navigator.serviceWorker.register('../sw.js', { scope: '../' }).then(function () {
      return Promise.race([G.navigator.serviceWorker.ready, new Promise(function (ok, no) {
        setTimeout(function () { no(new Error('เปิดตัวรับเตือนไม่สำเร็จ ลองโหลดหน้าใหม่')); }, 10000);
      })]);
    });
  }
  function unb64(s) { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(G.atob(s), function (c) { return c.charCodeAt(0); }); }
  function b64(buf) { var a = new Uint8Array(buf), s = ''; for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return G.btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function label() { var ua = G.navigator.userAgent; return /iphone/i.test(ua) ? 'iPhone' : /ipad/i.test(ua) ? 'iPad' : /android/i.test(ua) ? 'Android' : 'คอมพิวเตอร์'; }

  function create(api, demo) {
    var RM = G.TeamRemind;
    function save(sub) {
      var j = sub.toJSON ? sub.toJSON() : sub;
      return api.pushSave({ endpoint: j.endpoint, p256dh: j.keys && j.keys.p256dh, auth: j.keys && j.keys.auth, label: label() });
    }
    async function on() {
      if (demo) { await api.pushSave({}); try { G.localStorage.setItem(RM.DEMO_PUSH, '1'); } catch (e) {} return; }
      var sup = RM.support(false);
      if (sup !== 'ok') throw new Error(sup === 'denied' ? 'เครื่องนี้ปิดเตือนของแอปไว้ — เปิดในการตั้งค่าเบราว์เซอร์ก่อน' : sup === 'ios-install' ? 'ติดตั้งแอปลงหน้าจอโฮมก่อน แล้วเปิดจากไอคอน Outbound' : 'เครื่องนี้รับเตือนไม่ได้');
      var key = await api.pushKey();
      if (!key) throw new Error('ระบบส่งเตือนยังตั้งค่าไม่เสร็จ — บอกหัวหน้า');
      var perm = await G.Notification.requestPermission();
      if (perm !== 'granted') throw new Error(perm === 'denied' ? 'ถูกปิดเตือนไว้ — เปิดในการตั้งค่าเบราว์เซอร์ก่อน' : 'ยังไม่ได้กดอนุญาต');
      var reg = await swReady(), sub = await reg.pushManager.getSubscription();
      if (sub && sub.options && sub.options.applicationServerKey && b64(sub.options.applicationServerKey) !== key) { await sub.unsubscribe(); sub = null; }
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64(key) });
      await save(sub);
    }
    async function off() {
      if (demo) { try { G.localStorage.removeItem(RM.DEMO_PUSH); } catch (e) {} await api.pushDelete(''); return; }
      var sub = await RM.device(false, '../');
      if (!sub || !sub.endpoint) return;
      var ep = sub.endpoint;
      await sub.unsubscribe();
      await api.pushDelete(ep);
    }
    return { on: on, off: off, save: save };
  }

  G.TeamPush = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
