/**
 * @file team-film.js — หนังน้องกล่อง "กล่องใบสุดท้าย" 41 วินาที (art/film-box.mp4 · ภาพหน้าปก art/film-box.webp)
 *
 * ขึ้นให้ดูเองครั้งเดียวต่อคน (ต่อเครื่อง) แทนคลิปทักทายของวันนั้น — ตอนเปิดแอปครั้งแรกของวัน จะได้ไม่เด้งกลางงาน
 *   ไม่เล่นเอง: ขึ้นหน้าปกก่อน กด "ดูเลย" ค่อยโหลดไฟล์ (3.3 MB) แล้วเล่นพร้อมเสียง · กด "ข้าม" ก็นับว่าเห็นแล้ว
 *   ปิดแอปไปเฉย ๆ โดยยังไม่กดอะไร = วันหลังขึ้นอีก · ไม่ขึ้นเมื่อมี ?nointro หรือมาจากแตะเตือนประกาศ (หน้าแรกเป็นคนเช็ก)
 * ดูซ้ำ: เมนู → ดูหนัง (ลิงก์ #film ของหน้าแรก — team-shell.js)
 *
 * window.TeamFilm
 *   due(uid)           คนนี้ยังไม่เคยเห็นในเครื่องนี้ไหม (จำไม่ได้ / ไม่รู้ว่าใคร = ไม่ขึ้น)
 *   open(uid, again)   เปิดหน้าหนัง · again = เปิดดูซ้ำจากเมนู (ปุ่มเป็น ปิด แทน ข้าม / เข้าแอป)
 */
(function (G) {
  'use strict';
  var KEY = 'wms:team:film:', doc = G.document, box = null;

  function due(uid) { try { return !!uid && !G.localStorage.getItem(KEY + uid); } catch (e) { return false; } }
  function seen(uid) { try { if (uid) G.localStorage.setItem(KEY + uid, '1'); } catch (e) {} }

  function el(id) { return box.querySelector('#film-' + id); }
  /** ข้อความ + สองปุ่ม · end = ดูจบแล้ว ปุ่มหลักเป็นปุ่มออก */
  function say(title, sub, go, out, end) {
    el('t').textContent = title; el('s').textContent = sub;
    el('go').textContent = go; el('go').hidden = !go; el('go').className = end ? '' : 'go';
    el('out').textContent = out; el('out').className = end ? 'go' : '';
  }
  function cover() { el('v').innerHTML = '<img src="art/film-box.webp" alt="น้องกล่องอุ้มกล่องใบเล็กที่มีรูปหัวใจ" width="960" height="540">'; }

  function build() {
    box = doc.createElement('dialog');
    box.className = 'tm-film no-print';
    box.setAttribute('aria-labelledby', 'film-t');
    box.innerHTML = '<div class="tm-film-v" id="film-v"></div>' +
      '<div class="tm-film-t"><b id="film-t"></b><span id="film-s" role="status"></span></div>' +
      '<div class="tm-film-b"><button type="button" id="film-go"></button><button type="button" id="film-out"></button></div>';
    doc.body.appendChild(box);
  }

  function open(uid, again) {
    if (!doc.body) return;
    if (!box) build();
    if (box.open) return;
    var over = false, out = again ? 'ปิด' : 'เข้าแอป';

    function play() {
      seen(uid);
      var v = doc.createElement('video');
      v.controls = true; v.playsInline = true; v.preload = 'auto'; v.poster = 'art/film-box.webp';
      v.setAttribute('playsinline', ''); v.setAttribute('controlslist', 'nodownload noremoteplayback');
      v.onended = function () { if (over) return; cover(); say('กล่องทุกใบ มีคนรออยู่', again ? '' : 'ดูซ้ำได้ที่ เมนู → ดูหนัง', 'ดูอีกครั้ง', out, true); el('out').focus(); };
      v.onerror = function () { if (over) return; cover(); say('เปิดหนังไม่ได้', 'เน็ตอาจหลุด ลองใหม่ได้ หรือดูทีหลังที่ เมนู → ดูหนัง', 'ลองอีกครั้ง', out); };
      v.src = 'art/film-box.mp4';
      el('v').innerHTML = ''; el('v').appendChild(v);
      say('กล่องใบสุดท้าย', '', '', 'ปิด');
      var p = v.play && v.play();
      if (p && p.catch) p.catch(function () {});   // เครื่องไม่ยอมเล่นเอง — กดเล่นที่ตัวหนังได้
    }
    function done() {
      if (over) return; over = true;
      seen(uid);
      el('v').innerHTML = '';                      // หยุดเสียงทันที
      if (box.open) box.close();
    }

    cover();
    say('กล่องใบสุดท้าย', 'หนังน้องกล่อง 41 วินาที เปิดเสียงด้วยนะ', 'ดูเลย', again ? 'ปิด' : 'ข้าม');
    el('go').onclick = play;
    el('out').onclick = done;
    el('v').onclick = function (e) { if (e.target.tagName === 'IMG') play(); };
    box.onclose = done;                            // กด Esc / ปุ่มย้อนของมือถือ
    if (box.showModal) box.showModal(); else box.setAttribute('open', '');
    el('go').focus();
  }

  G.TeamFilm = { due: due, open: open };
})(window);
