/**
 * กันหน้าเว็บพังตอนเพิ่งขึ้นเว็บรุ่นใหม่ (แอปทีม public/team เท่านั้น ทำตอน build ไฟล์ใน public/ ไม่เปลี่ยน)
 *
 * GitHub Pages ให้เบราว์เซอร์จำไฟล์ได้ 10 นาที ตั้งเวลานี้เองไม่ได้ ช่วงนั้นหน้าเดียวกันได้ไฟล์ใหม่ปนไฟล์เก่า
 * ไฟล์ใหม่เรียกของที่ไฟล์เก่ายังไม่มี = เปิดหน้าไม่ขึ้น และกดรีเฟรชก็ไม่หาย (2 ม.ค. 2570: C.eve is not a function หน้าภาพรวม ออเดอร์ วางไฟล์)
 *
 * ไฟล์หน้าตา (.css) ก็ค้างได้เหมือนกัน ได้หน้าใหม่กับหน้าตาเก่า = หน้าเพี้ยน ปุ่มที่ควรซ่อนยังอยู่ (2 ม.ค. 2570 หน้ายิงตรวจ)
 *
 * วิธี: ท้ายไฟล์ .js กับ .css ทุกไฟล์ประทับเลขรุ่น (คิดจากเนื้อไฟล์ .css ประทับเป็นตัวแปร --wv-… ไม่มีผลกับหน้าตา) · ท้ายหน้ามีรายการว่าหน้านี้ต้องการรุ่นไหน
 * เปิดหน้าแล้วไม่ตรง = ถามเซิร์ฟเวอร์ใหม่ทุกไฟล์ของหน้า (ไฟล์ที่ไม่เปลี่ยนไม่โหลดซ้ำ) แล้วเปิดหน้าใหม่ให้เอง 1 ครั้ง (ต่อหน้าต่อนาที ไม่วนซ้ำ)
 * ไม่มีเน็ต โหลดไม่ได้ หรือนานเกิน 20 วินาที = เปิดต่อด้วยของที่มี เหมือนเดิมก่อนมีตัวนี้
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const mark = (text) => crypto.createHash('sha1').update(text).digest('hex').slice(0, 8);

/** รันในหน้าเว็บ ต่อจากสคริปต์ตัวสุดท้าย · want = {ไฟล์: เลขรุ่น} */
function check(want) {
  var w = window, d = document, have = w.__wv || {}, key = 'wms:fresh:' + location.pathname, old = 0, k, box, over = false;
  /* ไฟล์หน้าตาโหลดเสร็จก่อนสคริปต์นี้เสมอ (อยู่ใน <head>) อ่านเลขรุ่นจากตัวแปรได้เลย */
  function now(f) { return /\.css$/.test(f) ? w.getComputedStyle(d.documentElement).getPropertyValue('--wv-' + f.replace(/\W/g, '-')).replace(/["'\s]/g, '') : have[f]; }
  for (k in want) if (now(k) !== want[k]) old++;
  if (!old || navigator.onLine === false || !w.fetch) return;
  try { if (Date.now() - (+sessionStorage.getItem(key) || 0) < 60000) return; sessionStorage.setItem(key, String(Date.now())); } catch (e) { return; }
  var dark = d.documentElement.classList.contains('tm-dark');
  box = d.createElement('div'); box.setAttribute('role', 'status'); box.textContent = 'กำลังโหลดรุ่นใหม่…';
  box.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;font:600 18px/1.5 sans-serif;background:' + (dark ? '#0F172A;color:#fff' : '#fff;color:#0F172A');
  d.body.appendChild(box);
  function stay() { if (over) return; over = true; box.remove(); }
  var t = setTimeout(stay, 20000), urls = [], at = location.origin + '/';
  [].forEach.call(d.querySelectorAll('script[src],link[rel=stylesheet]'), function (x) { var u = x.src || x.href; if (u.indexOf(at) === 0 && urls.indexOf(u) < 0) urls.push(u); });
  Promise.all(urls.map(function (u) { return fetch(u, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(u); return r.arrayBuffer(); }); }))
    .then(function () { clearTimeout(t); if (!over) location.reload(); }, function () { clearTimeout(t); stay(); });
}

/** pages = {ที่อยู่หน้า: html} · read(ที่อยู่ไฟล์) = เนื้อไฟล์ หรือ null → {ที่อยู่: เนื้อใหม่} ของไฟล์ที่เปลี่ยน */
export function freshen(pages, read) {
  const out = {}, seen = {};
  const stamp = (file) => {
    if (file in seen) return seen[file];
    const text = read(file); if (text === null) return (seen[file] = '');
    const v = mark(text); out[file] = text + (file.endsWith('.css') ? '\n:root{--wv-' + file.replace(/\W/g, '-') + ':"' + v + '"}\n' : '\n;(window.__wv=window.__wv||{})[' + JSON.stringify(file) + ']="' + v + '";\n');
    return (seen[file] = v);
  };
  Object.keys(pages).forEach((page) => {
    const html = pages[page], want = {}, end = html.lastIndexOf('</body>'); if (end < 0) return;
    for (const m of html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<script src="([^"?#:]+\.js)"|<link rel="stylesheet" href="([^"?#:]+\.css)"\s*\/?>/g)) {
      const file = path.posix.join(path.posix.dirname(page), m[1] || m[2]), v = stamp(file); if (v) want[file] = v;
    }
    if (Object.keys(want).length) out[page] = html.slice(0, end) + '<script>(' + check + ')(' + JSON.stringify(want) + ')</script>\n' + html.slice(end);
  });
  return out;
}

/** ปลั๊กอิน Vite: หลัง build เสร็จ แก้ไฟล์ใน dist/team */
export function freshFiles(dir = 'team') {
  let root = '';
  return {
    name: 'fresh-files',
    apply: 'build',
    configResolved(c) { root = path.resolve(c.root, c.build.outDir); },
    closeBundle() {
      const pages = {}, at = path.join(root, dir); if (!fs.existsSync(at)) return;
      fs.readdirSync(at, { recursive: true }).map((f) => String(f).replace(/\\/g, '/')).filter((f) => f.endsWith('.html')).forEach((f) => { pages[dir + '/' + f] = fs.readFileSync(path.join(at, f), 'utf8'); });
      const out = freshen(pages, (f) => { const p = path.join(root, f); return p.startsWith(root) && fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; });
      Object.keys(out).forEach((f) => fs.writeFileSync(path.join(root, f), out[f]));
    },
  };
}
