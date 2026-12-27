/**
 * @file ord-clip.js — วิดีโอตอนแพ็กในแผ่นรายละเอียดออเดอร์: ขอคลิป → คอมโต๊ะส่งขึ้นเอง → ดูในหน้านี้ หรือส่งลิงก์ให้คนอื่น
 *
 * คลิปอยู่ที่คอมโต๊ะ ขึ้นเว็บเฉพาะออเดอร์ที่มีคนขอ (scan/scan-clip.js) เปิดได้ 7 วัน · ลิงก์ = scan/clip.html#k=รหัส ไม่ต้องล็อกอิน
 * OrdClip.create(A, {paint}) → {html(ออเดอร์, ประวัติการยิงที่โหลดแล้ว), mount(), act}
 *   A.clips = Map(ขนส่ง|เลขออเดอร์ → แถวจาก osync) · null = ฐานยังไม่มีส่วนนี้ หรือโลจิสไม่ได้รับสิทธิ์
 */
(function (G) {
  'use strict';

  const C = G.ScanCore;
  const mm = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

  function create(A, o) {
    const esc = A.esc, btn = A.btn, none = new Set(), vids = {}, wide = () => { try { return G.matchMedia('(min-width:1024px)').matches; } catch (e) { return true; } }, touch = () => { try { return !!G.navigator.share && G.matchMedia('(pointer:coarse)').matches; } catch (e) { return false; } };
    const live = (k) => { const r = A.clips && A.clips.get(k); return r && Date.parse(r.exp) > A.now() ? r : null; }, all = () => (A.clips ? Array.from(A.clips.values()).filter((r) => live(r.k)) : []);
    const when = (t) => (C.dayOf(t) === A.today() ? '' : C.dm(C.dayOf(t)) + ' ') + C.hm(t), desk = (l) => { const n = Array.from(new Set(l.map((c) => c.sn).filter(Boolean))); return n.length ? 'คอม ' + n.map(esc).join(' กับ ') : 'คอมโต๊ะแพ็ก'; };
    const link = (r) => new URL('../scan/clip.html', G.location.href.split(/[?#]/)[0]).href + (A.demo ? '?team=demo' : '') + '#k=' + r.tok, so = (r) => r.k.slice(r.k.indexOf('|') + 1);
    const words = (r) => 'คลิปแพ็กของ ' + so(r) + ' เปิดได้ถึง ' + C.dm(C.dayOf(r.exp));

    /** tale = {k, ev} ประวัติการยิงของออเดอร์ที่เปิดอยู่ (เฉพาะคนในทีม) · ยังโหลดไม่เสร็จ = ไม่มี ev */
    function html(x, tale) {
      if (!A.clips || x.ghost) return ''; const r = live(x.k), k = ' data-k="' + esc(x.k) + '"', sec = (h) => '<section class="cv"><h3>วิดีโอตอนแพ็ก</h3>' + h + '</section>', seen = [];
      const ev = tale && tale.k === x.k && tale.ev ? tale.ev.filter((e) => e.k === 'clip' && e.x && e.x.f && !seen.includes(e.x.f) && seen.push(e.x.f)) : null;
      if (!r) {
        if (none.has(x.k) || (ev && !ev.length && x.L.some((u) => u.st === 'done'))) return sec('<p class="mu">ไม่มีวิดีโอ ออเดอร์นี้ไม่ได้แพ็กที่โต๊ะที่มีกล้อง</p>');
        if (A.own ? !ev || !ev.length : !x.L.some((u) => u.st === 'done')) return '';
        return sec('<p>' + (ev ? (ev.length > 1 ? ev.length + ' คลิป รวม ' : '') + mm(ev.reduce((n, e) => n + (+e.x.s || 0), 0)) + ' นาที อยู่ที่' + desk(ev) : 'วิดีโออยู่ที่คอมโต๊ะแพ็ก') + '</p>' + (A.can.clip ? '<div class="row">' + btn('clipask', 'ขอคลิป', k, 'sm pri') + (ev && wide() ? '<a class="cv-l" href="../scan/' + G.TeamGate.q() + '#story=' + encodeURIComponent(ev[0].l) + '">นั่งอยู่ที่คอมนั้น เปิดดูได้เลย</a>' : '') + '</div>' : ''));
      }
      const box = (c) => { const b = x.bx.find((y) => y.u && y.u.id === c.l); return c.lab || (b && b.t) || ''; }, by = (u) => r.c.filter((c) => c.u === u), up = by('up'), wait = by('ask'), miss = by('miss'), big = miss.some((c) => c.why === 'big'), extra = ev && ev.some((e) => !r.c.some((c) => c.f === e.x.f));
      return sec(up.map((c) => '<div class="cv-1"><div data-cv="' + r.id + '/' + c.i + '"></div><p class="mu">' + [esc(box(c)), mm(c.s) + ' นาที', 'แพ็ก ' + when(c.t)].filter(Boolean).join(' · ') + '</p></div>').join('') +
        (wait.length ? '<p><b>' + (up.length ? 'รออีก ' + wait.length + ' คลิป' : 'ขอแล้ว ' + when(r.at)) + '</b> ' + desk(wait) + ' จะส่งขึ้นเอง</p><p class="mu">เกิน 2 นาทียังไม่มา แปลว่าคอมนั้นปิดหน้ายิงตรวจอยู่ เปิดเมื่อไรคลิปมาเอง</p>' : '') +
        (miss.length ? '<p class="bad">' + (big ? 'คลิปยาวเกินไป ให้ก๊อปจาก' + desk(miss) + ' แทน' : 'หาไฟล์ไม่เจอที่' + desk(miss) + ' อาจถูกลบหรือย้ายที่') + '</p>' : '') +
        '<div class="row">' + (up.length || wait.length ? (touch() ? btn('clipsend', 'ส่งลิงก์', k, 'sm pri') + btn('cliplink', 'คัดลอกลิงก์', k) : btn('cliplink', 'คัดลอกลิงก์', k, up.length ? 'sm pri' : 'sm')) : '') + (A.can.clip && ((miss.length && !big) || extra) ? btn('clipask', extra ? 'ขอคลิปเพิ่ม' : 'ขอใหม่', k) : '') + (A.can.act ? btn('clipdrop', up.length ? 'เอาออกจากเว็บ' : wait.length ? 'ไม่ต้องแล้ว' : 'ปิดเรื่องนี้', k) : '') + '</div>' +
        '<p class="mu">' + (up.length ? 'เปิดได้ถึง ' + when(r.exp) + (r.seen ? ' · คนที่ได้ลิงก์เปิดดูแล้ว' : '') : wait.length ? 'ส่งลิงก์ไปก่อนได้ คลิปขึ้นเองเมื่อมาถึง' : 'ขอเมื่อ ' + when(r.at)) + (r.by ? ' · ขอโดย ' + esc(r.by) : '') + (A.can.act && all().length > 1 ? ' · <button type="button" class="cv-l" data-a="clipall">คลิปบนเว็บทั้งหมด</button>' : '') + '</p>');
    }

    /** ใส่ตัวเล่นลงช่องหลังวาด · ตัวเดิมใช้ต่อ จอวาดใหม่แล้ววิดีโอไม่เริ่มใหม่ */
    function mount() {
      const used = new Set();
      A.$('o-dr').querySelectorAll('[data-cv]').forEach((e) => {
        const id = e.dataset.cv, r = all().find((x) => id.indexOf(x.id + '/') === 0), c = r && r.c.find((x) => id === r.id + '/' + x.i); if (!c || !c.url) return; used.add(id); if (e.firstChild) return;
        if (!vids[id]) { vids[id] = G.document.createElement('div'); vids[id].className = 'cv-v'; G.ScanClip.mount(vids[id], { url: c.url, name: so(r) + '_' + c.i, api: A.api }); } e.append(vids[id]);
      });
      Object.keys(vids).forEach((id) => { if (!used.has(id)) { const v = vids[id].querySelector('video'); if (v) v.pause(); delete vids[id]; } });
    }

    async function send(p, ok) { try { await A.y.run((api, rev) => api.clipAsk(p, rev)); if (ok) A.toast(ok); return true; } catch (e) { if (/ไม่มีคลิป/.test(e.message || '')) { none.add(p.k); o.paint(); return false; } A.toast(A.fail(e), null, true); if (/ที่เก็บคลิปบนเว็บเต็ม/.test(e.message || '') && A.can.act) list(); return false; } }
    function list() {
      const l = all().sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
      A.dlg('คลิปบนเว็บ', l.length ? '<p class="mu">ครบ 7 วันลบเอง ไฟล์จริงยังอยู่ที่คอมโต๊ะ</p><div class="cv-t">' + l.map((r) => { const n = r.c.filter((c) => c.u === 'up').length, k = ' data-k="' + esc(r.k) + '"'; return '<div class="row"><button type="button" class="cv-l c" data-a="clipopen"' + k + '>' + esc(so(r)) + '</button><span class="mu">' + (n ? 'ถึง ' + when(r.exp) + (r.seen ? ' เปิดดูแล้ว' : '') : r.c.some((c) => c.u === 'ask') ? 'รอคอมส่ง' : 'หาไฟล์ไม่เจอ') + '</span><span class="sp"></span>' + btn('clipdrop', 'เอาออก', k + ' data-n="1"') + '</div>'; }).join('') + '</div>' : '<p>ยังไม่มีคลิปบนเว็บ</p>');
    }
    const act = {
      clipask: async (d, b) => { b.disabled = true; if (await send({ op: 'ask', k: d.k }, 'ขอแล้ว คลิปมาถึงขึ้นตรงนี้เอง')) o.paint(); else if (b.isConnected) b.disabled = false; },
      clipdrop: (d, b) => A.sure(b, async () => { if (await send({ op: 'drop', k: d.k }, 'เอาออกแล้ว ลิงก์เดิมเปิดไม่ได้อีก')) { o.paint(); if (d.n) list(); G.ScanClip.sweep(A.api); } }),
      cliplink: (d) => { const r = live(d.k); if (r) A.copy(words(r) + '\n' + link(r), 'คัดลอกลิงก์แล้ว วางใน LINE ได้เลย'); },
      clipsend: (d) => { const r = live(d.k); if (r) G.navigator.share({ text: words(r), url: link(r) }).catch((e) => { if (e && e.name !== 'AbortError') act.cliplink(d); }); },
      clipall: list, clipopen: (d) => { A.shut(); o.open(d.k); },
    };
    return { html, mount, act, live };
  }

  G.OrdClip = { create, mm };
})(typeof window !== 'undefined' ? window : globalThis);
