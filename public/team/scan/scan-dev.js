/**
 * @file scan-dev.js — เรื่องของ "เครื่องนี้": ใช้ยิงอย่างเดียว · เปิดได้แม้ไม่มีเน็ต · จอดับเองตอนพัก · เช็กเครื่อง
 *
 *   ใช้ยิงอย่างเดียว  จำในเครื่อง (wms:team:scan:gun) → เปิดแอปแล้วเข้าหน้ายิงเลย มีแค่จอตรวจ ไม่มีเมนูของแอป หัวเพจ และแท็บ (ตัวพาไป = ต้นไฟล์ ../index.html)
 *                  ตั้งชื่อเครื่องขึ้นต้นด้วย PDA บนจอเล็ก = เปิดให้เอง (scan-app.js setStation)
 *   ไม่มีเน็ต        ทุกครั้งที่เปิดหน้าตอนมีเน็ต เก็บไฟล์ชุดที่หน้านี้ใช้ไว้ในเครื่องทั้งชุด · ../sw.js หยิบมาใช้เฉพาะตอนต่อเน็ตไม่ได้
 *                    เก็บแค่ไฟล์หน้าเว็บ ไม่มีข้อมูลออเดอร์ (ออเดอร์อยู่ใน IndexedDB ของ scan-sync.js)
 *   จอดับเอง        กันจอดับเฉพาะตอนใช้งาน ไม่ได้ยิงครบเวลา = ปล่อยให้เครื่องดับจอเอง · จอแดงกับตอนอัดวิดีโอไม่ปล่อย
 * ScanDev.gun() · setGun(ใช้ไหม) · asked() · small() · save() · ready() · awake(o) · check(o) · tell(ผล) · files(รายชื่อ, ที่อยู่หน้า) · rest(นาที, o)
 */
(function (G) {
  'use strict';

  const BOX = 'wms-scan', FLAG = 'scan/gun', FONT = 'https://fonts.googleapis.com/css2';
  const D = G.document, demo = !!G.location && /[?&]team=demo\b/.test(G.location.search || ''), KEY = 'wms:team:' + (demo ? 'demo:' : '') + 'scan:gun';
  const team = () => new URL('../', G.location.href.split(/[?#]/)[0]).href;
  const read = () => { try { return G.localStorage.getItem(KEY); } catch (e) { return null; } };

  /* ══ ใช้ยิงอย่างเดียว ══ */
  const gun = () => read() === '1', asked = () => read() !== null;
  const small = () => { try { return G.matchMedia('(max-width:1023px)').matches; } catch (e) { return false; } };
  function setGun(on) {
    try { G.localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) { /* จำไม่ได้ก็ใช้รอบนี้ */ }
    D.documentElement.classList.toggle('sc-gun', !!on); return flag();
  }
  /** บอก sw.js ด้วย: เปิดแอปตอนไม่มีเน็ต ให้พามาหน้ายิง */
  async function flag() {
    if (!G.caches || demo) return;
    try { const c = await G.caches.open(BOX); if (gun()) await c.put(team() + FLAG, new G.Response('1')); else await c.delete(team() + FLAG); } catch (e) { /* ไม่มีที่เก็บ */ }
  }

  /* ══ เปิดได้แม้ไม่มีเน็ต ══ */
  /** ไฟล์ที่ต้องเก็บ: ที่เขียนไว้ในหน้า (src / href) + ที่หน้านี้โหลดจริง (รูป เสียงพูด ตัวล็อกอิน ฟอนต์) */
  function files(list, page, sdk, html) {
    const me = page.split(/[?#]/)[0].replace(/index\.html$/, ''), site = new URL('../../', me).href, out = new Set([me]);
    ((html || '').match(/(?:src|href)="[^"#?:]+"/g) || []).map((x) => new URL(x.split('"')[1], me).href).concat(list).forEach((u) => {
      if (u.indexOf(site) === 0) { const f = u.split(/[?#]/)[0]; if (/\.(js|css|webp|png|jpg|svg|mp3|webmanifest)$/.test(f) && !/\/sw\.js$/.test(f)) out.add(f); } else if (u === sdk || u.indexOf(FONT) === 0) out.add(u);
    });
    return Array.from(out);
  }
  /** เก็บทั้งชุดหรือไม่เก็บเลย — ไฟล์สำคัญขาดตัวเดียว ใช้ชุดเดิมต่อ ไม่ให้เก่าปนใหม่ */
  async function save() {
    if (!G.caches || !G.navigator.serviceWorker || !G.performance) return false;
    try {
      await G.navigator.serviceWorker.register('../sw.js', { scope: '../' });
      const load = (u) => G.fetch(u, { cache: 'no-cache', credentials: 'omit' }).then((r) => (r.ok ? r : null), () => null), own = (u) => u.indexOf(G.location.origin) === 0;
      const page = await load(team() + 'scan/'); if (!page) return false;
      const l = files(G.performance.getEntriesByType('resource').map((x) => x.name), team() + 'scan/', (G.TeamDB || {}).SDK, await page.clone().text()), got = await Promise.all(l.map((u, i) => (i ? load(u) : page)));
      if (l.some((u, i) => !got[i] && own(u) && /(\/|\.js|\.css)$/.test(u))) return false;
      const c = await G.caches.open(BOX); for (let i = 0; i < l.length; i++) if (got[i]) await c.put(l[i], got[i]);
      const keep = new Set(l.concat(team() + FLAG)); for (const k of await c.keys()) if (!keep.has(k.url)) await c.delete(k);
      await flag(); if (gun() && G.navigator.storage && G.navigator.storage.persist && /Chrome/.test(G.navigator.userAgent)) G.navigator.storage.persist().catch(() => {});      // งานที่ค้างในเครื่องไม่ถูกล้างตอนที่เต็ม
      return true;
    } catch (e) { return false; }
  }
  async function ready() {
    if (!G.caches || !G.navigator.serviceWorker) return false;
    try { const c = await G.caches.open(BOX), r = await G.navigator.serviceWorker.getRegistration('../'), sdk = (G.TeamDB || {}).SDK; return !!(r && r.active && await c.match(team() + 'scan/') && (demo || !sdk || await c.match(sdk))); } catch (e) { return false; }
  }

  /* ══ จอดับเองตอนพัก ══ */
  /** ไม่ได้ใช้มา min นาที ปล่อยให้จอดับได้หรือยัง · มีใบเปิดค้าง = รอนานกว่า (ห่อของอยู่) */
  const rest = (min, o) => !o.lock && !o.rec && min >= (o.open ? 10 : 3);
  /** o = {can(), now() → {lock, rec, open}} · คืน {hit() มีการใช้งาน, tick() เรียกเป็นระยะ, on()} */
  function awake(o) {
    let hold = null, asking = false, last = Date.now();
    function hit() {
      last = Date.now(); if (hold || asking || !o.can() || !G.navigator.wakeLock || D.hidden) return; asking = true;
      G.navigator.wakeLock.request('screen').then((w) => { asking = false; hold = w; w.addEventListener('release', () => { if (hold === w) hold = null; }); }, () => { asking = false; });
    }
    function tick() { if (!hold || !rest((Date.now() - last) / 6e4, o.now())) return; const w = hold; hold = null; w.release().catch(() => {}); }
    return { hit, tick, on: () => !!hold };
  }

  /* ══ เช็กเครื่อง ══ */
  const chrome = (ua) => +((/Chrom(?:e|ium)\/(\d+)/.exec(ua) || [])[1] || 0);
  /** จากสิ่งที่วัดได้ → รายการที่คนอ่านรู้เรื่อง: [ok | warn | bad, เรื่อง, ผลกับวิธีแก้] */
  function check(m) {
    const l = [], add = (k, t, s) => l.push([k, t, s]);
    if (m.snd) add('ok', 'เสียง', 'เพิ่งส่งเสียงเตือนไป ไม่ได้ยินให้เร่งเสียงที่ปุ่มข้างเครื่อง'); else add('bad', 'เสียง', 'ยังไม่ดัง แตะจอแล้วเช็กอีกครั้ง ยังไม่ดังให้อัปเดต Chrome');
    if (m.net === 'auth') add('bad', 'เน็ต', 'ต้องล็อกอินใหม่'); else if (m.net !== 'on') add('warn', 'เน็ต', 'ต่อไม่ได้ตอนนี้ ยิงได้ตามปกติ ส่งขึ้นเองตอนเน็ตกลับ'); else if (m.ms > 3000) add('warn', 'เน็ต', 'ต่อได้แต่ช้า ' + (m.ms / 1000).toFixed(1) + ' วินาที ยิงได้ตามปกติ'); else add('ok', 'เน็ต', 'ต่อได้ปกติ');
    if (!m.idb) add('bad', 'เก็บงานในเครื่อง', 'เก็บไม่ได้ ปิดหน้าแล้วงานที่ยังไม่ส่งจะหาย ห้ามเปิดแบบไม่ระบุตัวตน'); else add('ok', 'เก็บงานในเครื่อง', 'ปิดเครื่องแล้วงานไม่หาย');
    if (m.kept) add('ok', 'เปิดตอนไม่มีเน็ต', 'เปิดได้'); else add('warn', 'เปิดตอนไม่มีเน็ต', 'ยังไม่พร้อม ต่อเน็ตแล้วรีเฟรชหน้านี้ 1 ครั้ง');
    if (!m.dlg) add('bad', 'เบราว์เซอร์', 'เก่าเกินไป อัปเดต Chrome ใน Play Store'); else if (!m.fit) add('warn', 'เบราว์เซอร์', (m.ver ? 'Chrome ' + m.ver + ' ' : '') + 'เก่า ใช้ได้ แต่ควรอัปเดตใน Play Store'); else add('ok', 'เบราว์เซอร์', (m.ver ? 'Chrome ' + m.ver + ' ' : '') + 'ใหม่พอ');
    if (m.lock) add('ok', 'จอไม่ดับตอนยิง', 'ไม่ได้ยิง 3 นาทีแล้วดับเอง ประหยัดแบต'); else add('warn', 'จอไม่ดับตอนยิง', 'เครื่องนี้กันจอดับไม่ได้ ตั้งเวลาปิดหน้าจอในเครื่องให้นานขึ้น');
    if (m.small) { if (m.icon) add('ok', 'ไอคอนบนหน้าจอ', 'เปิดจากไอคอนแล้ว'); else add('warn', 'ไอคอนบนหน้าจอ', 'ยังเปิดจากเบราว์เซอร์ กด ⋮ มุมขวาบนของ Chrome แล้วเลือก เพิ่มลงในหน้าจอหลัก'); }
    return l;
  }
  /** สรุปบรรทัดเดียว */
  function tell(l) { const b = l.filter((x) => x[0] === 'bad').length, w = l.filter((x) => x[0] === 'warn').length; return b ? ['bad', 'ยังไม่พร้อม แก้ ' + b + ' ข้อก่อน'] : w ? ['warn', 'ใช้ยิงได้ มี ' + w + ' ข้อที่ควรทำ'] : ['ok', 'เครื่องนี้พร้อมใช้']; }
  /** วัดของจริงบนเครื่องนี้ · o = {snd() → เสียงเปิดไหม, net() → 'on' | 'off' | 'auth', idb} */
  async function look(o) {
    const has = (p, v) => { try { return G.CSS.supports(p, v); } catch (e) { return false; } }, t = Date.now(), snd = await o.snd();
    const net = await Promise.race([o.net(), new Promise((r) => setTimeout(() => r('off'), 10000))]), ms = Date.now() - t; if (net === 'on' && !await ready()) await save();
    return { snd, net, ms, idb: o.idb, kept: await ready(), dlg: !!(G.HTMLDialogElement && G.indexedDB), fit: has('height', '1dvh'), ver: chrome(G.navigator.userAgent), lock: !!G.navigator.wakeLock, small: small(), icon: !!(G.matchMedia('(display-mode: standalone)').matches || G.navigator.standalone), size: G.innerWidth + '×' + G.innerHeight };
  }

  /* Chrome เก่าไม่รู้จัก dvh: บอกความสูงจอจริงให้ scan.css (100vh นับแถบที่อยู่ด้วย ปุ่มล่างจะจม) */
  if (D && !(G.CSS && G.CSS.supports && G.CSS.supports('height', '1dvh'))) { const h = () => D.documentElement.style.setProperty('--sc-h', G.innerHeight + 'px'); h(); G.addEventListener('resize', h); }

  G.ScanDev = { gun, asked, small, setGun, files, save, ready, rest, awake, check, tell, look, BOX, FLAG };
})(typeof window !== 'undefined' ? window : globalThis);
