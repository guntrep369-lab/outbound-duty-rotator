/**
 * @file setup-io.js — หน้าตั้งค่ารวม: โหลดค่าจากที่เก็บเดิมของแต่ละโมดูล แล้วบันทึกกลับที่เดิม
 *
 * โหลดทุกก้อนพร้อมกัน ก้อนไหนโหลดไม่ได้ เสียแค่หมวดนั้น หน้าอื่นของตั้งค่ายังใช้ได้
 * ก่อนบันทึกอ่านของล่าสุดมาเทียบทุกครั้ง: ช่องที่คนอื่นแก้ไปแล้วระหว่างที่เปิดหน้านี้ค้างไว้ ไม่ทับ บอกให้ดูก่อน
 * บันทึกได้บางก้อน = ก้อนที่ได้ถือว่าเสร็จ ก้อนที่ไม่ได้ยังค้างในแถบบันทึกพร้อมเหตุผล
 * แก้ล่าสุด เก็บใน team_kv kpi/setlog (พนักงานไม่เห็น หัวหน้าเขียนคนเดียว) — ไม่เก็บเนื้ออีเมล ลิงก์ หรือรหัส
 *
 * SetupIo.create({db, demo, me, today, roster, changed(ก้อน)}) → {D, load, reload(ก้อน), save(คีย์, ก่อนแก้, หลังแก้, M), note([ข้อความ]), log,
 *   link: {url, mine, text, set(k, 'on' | 'off')}, dev: {read, set}, mailTest(url), file()}
 */
(function (G) {
  'use strict';

  var K = { mail: 'daily/cfg', kpi: 'kpi/cfg', proof: 'kpi/proof', skill: 'skill/cfg', log: 'kpi/setlog' }, MAX = 40, TRY = 4;
  var WHERE = { scan: 'งานส่งของ', mail: 'อีเมลสรุปรายวัน', remind: 'เตือนปิดกะ', task: 'เตือนงานหัวหน้า', fuel: 'เติมน้ำมัน', ppl: 'คนเติมน้ำมัน', boss: 'คนตรวจใบน้ำมัน', skill: 'แต้ม', kpi: 'เป้า KPI', proof: 'ผลของแอป' };
  function fail(t) { var e = new Error(t); e.team = true; return e; }
  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }

  function create(o) {
    var C = G.SetupCore, db = o.db, D = { demo: !!o.demo, today: o.today, kpiFrom: o.today.slice(0, 7), roster: o.roster(), dev: {} }, rev = {}, api = {}, log = [], LS = o.store || G.localStorage;
    var get = function (k) { try { return LS.getItem(k); } catch (e) { return null; } }, put = function (k, v) { try { if (v === null) LS.removeItem(k); else LS.setItem(k, v); } catch (e) { /* จำไม่ได้ก็ใช้รอบนี้ */ } }, json = function (k) { try { var v = JSON.parse(get(k) || 'null'); return isObj(v) ? v : {}; } catch (e) { return {}; } };
    var fuel = function () { return api.fuel || (api.fuel = G.FuelDB.open(db)); }, rem = function () { return api.rem || (api.rem = G.TeamRemind.open(db)); };
    var scan = function () { return api.scan || (api.scan = G.ScanDB.open(db, undefined, o.demo ? { seed: function () { return G.ScanDemo.seed(); } } : {})); };
    function text(e) { return e && e.team ? e.message : G.TeamDB && G.TeamDB.thai ? G.TeamDB.thai(e) : String((e && e.message) || e); }

    /* ══ โหลด ══ */
    var take = {
      mail: function (r) { rev.mail = r ? r.rev : 0; D.mail = (r && r.v) || {}; },
      kpi: function (r) { rev.kpi = r ? r.rev : 0; D.kpiRaw = (r && r.v) || {}; D.kpi = G.TeamKpi.cfgOf(D.kpiRaw); },
      proof: function (r) { rev.proof = r ? r.rev : 0; D.proof = (r && r.v) || {}; },
      skill: function (r) { rev.skill = r ? r.rev : 0; D.skill = G.TeamSkill.cfgOf(r && r.v); },
      log: function (r) { rev.log = r ? r.rev : 0; log = r && isObj(r.v) && Array.isArray(r.v.items) ? r.v.items.filter(function (x) { return x && typeof x.t === 'string'; }) : []; },
    };
    async function kv(names) {
      var rows = await db.kvGet(names.map(function (n) { return K[n]; }));
      names.forEach(function (n) { take[n](rows.filter(function (r) { return r.k === K[n]; })[0]); });
    }
    /** ลิงก์ 3 แบบอยู่คนละฟังก์ชันในฐาน อันหนึ่งพังไม่พาอันอื่นพัง */
    async function links() {
      var L = {}, sh = await db.shareState(), one = async function (k, fn) { try { L[k] = await fn(); } catch (e) { L[k] = { err: text(e) }; } };
      L.hr = sh.hr || {}; L.logis = sh.logis || {}; L.skill = sh.skill || {}; D.backup = sh.backup || null;
      var s = scan(); await Promise.all([one('tell', function () { return s.tellLink(); }), one('send', function () { return s.link(); }), one('see', function () { return s.seeLink(); })]);
      Object.keys(L).forEach(function (k) { if (!L[k]) L[k] = {}; }); D.links = L;
    }
    var SRC = {
      kv: { f: function () { return kv(['mail', 'kpi', 'proof', 'skill', 'log']); }, of: ['mail', 'kpi', 'proof', 'skill'] },
      scan: { f: async function () { var r = await scan().peek(); rev.scan = r.rev; D.scan = r.conf; }, of: ['scan'] },
      remind: { f: async function () { D.remind = (await rem().get()) || null; }, of: ['remind'] },
      task: { f: async function () { D.task = await rem().taskGet(); }, of: ['task'] },
      fuel: { f: async function () { D.fuel = await fuel().load(o.today, o.today); }, of: ['fuel'] },
      members: { f: async function () { D.members = await db.members(); }, of: ['members'] },
      who: { f: async function () { D.who = await rem().pushWho(); }, of: ['who'] },
      links: { f: links, of: ['links', 'backup'] },
    };
    var HOME = { mail: 'kv', kpi: 'kv', proof: 'kv', skill: 'kv', backup: 'links' };
    async function one(n) { var s = SRC[n]; try { await s.f(); } catch (e) { s.of.forEach(function (k) { if (D[k] === undefined || (isObj(D[k]) && D[k].err)) D[k] = { err: text(e) }; }); } if (o.changed) o.changed(s.of); }
    function load() { return Promise.all(Object.keys(SRC).map(one)); }
    /** โหลดก้อนเดียวใหม่ · เคลียร์ข้อผิดพลาดเดิมก่อน หน้าจะขึ้นว่ากำลังโหลด */
    function reload(k) { var n = HOME[k] || k; SRC[n].of.forEach(function (x) { if (isObj(D[x]) && D[x].err) D[x] = undefined; }); return one(n); }

    /* ══ บันทึก ══ */
    var FRESH = { scan: SRC.scan.f, remind: SRC.remind.f, task: SRC.task.f, fuel: SRC.fuel.f, ppl: SRC.fuel.f, boss: SRC.fuel.f, mail: function () { return kv(['mail']); }, kpi: function () { return kv(['kpi']); }, proof: function () { return kv(['proof']); }, skill: function () { return kv(['skill']); } };
    var NOW = { scan: function () { return D.scan; }, mail: function () { return D.mail; }, remind: function () { return D.remind; }, task: function () { return D.task; }, fuel: function () { return D.fuel; }, ppl: function () { return D.fuel; }, boss: function () { return D.fuel; }, skill: function () { return D.skill; }, kpi: function () { return D.kpiRaw; }, proof: function () { return D.proof; } };
    async function kvPut(n, v) { var r = await db.kvSave([{ k: K[n], v: v, base: rev[n] || 0 }], o.me()); if (r && r.conflict) return false; rev[n] = r.revs[K[n]]; return true; }
    var PUT = {
      scan: async function (p) { var r = await scan().conf(p, rev.scan); D.scan = (r && r.conf) || Object.assign({}, D.scan, p); if (r && r.rev) rev.scan = r.rev; return true; },
      mail: async function (v) { v.at = Date.now(); v.by = o.me(); if (!await kvPut('mail', v)) return false; D.mail = v; return true; },
      kpi: async function (v) { if (!await kvPut('kpi', v)) return false; D.kpiRaw = v; D.kpi = G.TeamKpi.cfgOf(v); return true; },
      proof: async function (v) { if (!await kvPut('proof', v)) return false; D.proof = v; return true; },
      skill: async function (v) { if (!await kvPut('skill', v)) return false; D.skill = G.TeamSkill.cfgOf(v); return true; },
      remind: async function (p) { D.remind = (await rem().set(p)) || p; return true; },
      task: async function (p) { D.task = (await rem().taskSet(p)) || p; return true; },
      fuel: async function (p) { await fuel().cfgSave(p); await SRC.fuel.f(); return true; },
      ppl: async function (L) { await fuel().peopleSave(L); await SRC.fuel.f(); return true; },
      boss: async function (ids) { await fuel().bossSave(ids); await SRC.fuel.f(); return true; },
    };
    /** ก้อนเดียว → {ok: ช่องที่บันทึกแล้ว, clash: ช่องที่คนอื่นแก้ไปก่อน} · ของที่คนอื่นแก้เป็นค่าเดียวกันพอดี = ถือว่าเสร็จ */
    async function saveOne(src, ks, S, now) {
      var clash = [], rest = ks;
      for (var i = 0; i < TRY; i++) {
        await FRESH[src](); var R = C.read(D);
        clash = ks.filter(function (k) { return String(R[k]) !== String(S[k]) && String(R[k]) !== String(now[k]); }); rest = ks.filter(function (k) { return clash.indexOf(k) < 0; });
        if (!rest.length || await PUT[src](C.pack(src, rest, now, NOW[src](), D))) return { ok: rest, clash: clash };
      }
      throw fail('มีคนบันทึกพร้อมกันหลายครั้ง กดบันทึกอีกครั้ง');
    }
    /** ks = ช่องที่แก้ · S = ค่าก่อนแก้ · now = ค่าที่จะบันทึก → {ok, clash, bad: [[ก้อน, ข้อความ, ช่อง]]} */
    async function save(ks, S, now, M) {
      var by = {}, out = { ok: [], clash: [], bad: [] }; now = Object.assign({}, now); ks.forEach(function (k) { var s = M.F[k].src; (by[s] = by[s] || []).push(k); });
      var run = async function (list) { for (var i = 0; i < list.length; i++) { var s = list[i]; if (!by[s]) continue; try { var r = await saveOne(s, by[s], S, now); out.ok = out.ok.concat(r.ok); out.clash = out.clash.concat(r.clash); } catch (e) { out.bad.push([WHERE[s], text(e), by[s]]); } } };
      await Promise.all([['scan'], ['mail'], ['remind'], ['task'], ['skill'], ['kpi'], ['proof'], ['fuel', 'ppl', 'boss']].map(run));      // น้ำมัน 3 เรื่องอ่านก้อนเดียวกัน ทำทีละเรื่อง
      if (out.ok.indexOf('g.cut') >= 0) { var w = json('wms:team:load'); if (now['g.cut']) w.cut = now['g.cut']; else delete w.cut; put('wms:team:load', JSON.stringify(w)); }      // แท็บภาระงานในเครื่องนี้ใช้วันเดียวกัน
      var lines = out.ok.filter(function (k) { return !(k.slice(0, 2) === 'a.' && out.ok.indexOf('on.' + k) >= 0 && !now['on.' + k]); }).map(function (k) { return C.what(k, S, now, M.F, true); });
      if (lines.length) await note(lines); return out;
    }
    /** จดว่าแก้อะไร — จดไม่ได้ไม่ทำให้การบันทึกพัง */
    async function note(lines) {
      var at = Date.now(), me = o.me();
      for (var i = 0; i < TRY; i++) { try { await kv(['log']); var v = { v: 1, items: lines.map(function (t) { return { at: at, by: me, t: String(t).slice(0, 160) }; }).concat(log).slice(0, MAX) }; if (await kvPut('log', v)) { log = v.items; return; } } catch (e) { return; } }
    }

    /* ══ ลิงก์ให้คนนอก ══ ฐานเก็บแต่ค่าแฮช รหัสจริงอยู่ในเครื่องที่สร้าง (ลิงก์เซลอ่านกลับได้จากฐาน) */
    var of = function (k) { return C.LINKS.filter(function (l) { return l.k === k; })[0]; }, LAT = 'wms:team:linkAt', same = function (a, b) { return Math.abs(Date.parse(a) - Date.parse(b)) < 1000; };
    var keyOf = function (l) { return l.api === 'share' ? 'wms:team:' + l.keep : 'wms:team:' + (o.demo ? 'demo:' : '') + l.keep; };
    /** รหัสที่เครื่องนี้มี และยังเป็นตัวที่ใช้อยู่ · '' = สร้างจากเครื่องอื่น */
    function codeOf(k) {
      var l = of(k), s = (D.links || {})[k]; if (!s || !s.at) return ''; if (k === 'see') return s.tok || '';
      if (l.api === 'share') { var c = get(keyOf(l)) || '', t = json(LAT)[k]; return c && (!t || same(t, s.at)) ? c : ''; }
      var m = json(keyOf(l)); return m.k && m.at && same(m.at, s.at) ? m.k : '';
    }
    function url(k) { var c = codeOf(k); return c ? new G.URL('../' + of(k).page + (o.demo ? '?team=demo' : ''), G.location.href.split(/[?#]/)[0]).href + '#k=' + encodeURIComponent(c) : ''; }
    function words(k) { var u = url(k); return k === 'see' && u && G.OrdLink ? G.OrdLink.note(u) : u; }
    function secret() { return Array.from(G.crypto.getRandomValues(new Uint8Array(32)), function (x) { return (x % 36).toString(36); }).join(''); }
    async function setLink(k, how) {
      var l = of(k), c = how === 'off' ? '' : secret(), was = (D.links || {})[k], r;
      if (l.api === 'share') {
        await db.shareSet(k, c); var sh = await db.shareState(), t = json(LAT); r = sh[k] || {}; if (c) { put(keyOf(l), c); t[k] = r.at; } else { put(keyOf(l), null); delete t[k]; } put(LAT, JSON.stringify(t));
      } else { r = (await scan()[l.api](c)) || {}; if (k !== 'see') put(keyOf(l), c ? JSON.stringify({ k: c, at: r.at }) : null); }
      D.links[k] = r; await note([(how === 'off' ? 'ปิดลิงก์ ' : was && was.at ? 'เปลี่ยนลิงก์ ' : 'เปิดลิงก์ ') + l.t]);
    }

    /* ══ เครื่องนี้ ══ คีย์เดิมของแต่ละหน้า มีผลทันที */
    var STN = 'wms:team:scan:stn', SND = 'wms:team:scan:snd', PRN = 'wms:team:pick:desk', RATE = 'wms:team:reqrates';
    function stn() { return json(STN); }
    function camKey() { return o.demo ? 'wms:team:demo:scan:cam:' + (stn().id || '') : 'wms:team:scan:cam'; }
    function cam() { return Object.assign({ on: false, dev: '', h: 720, keep: 60 }, json(camKey())); }
    function rate(v) { return typeof v === 'number' ? String(v) : typeof v === 'string' ? v : ''; }
    function readDev(push) {
      var s = json(SND), r = json(RATE), c = cam();
      D.dev = { theme: G.TeamShell ? G.TeamShell.theme() : 'auto', push: !!push, name: stn().name || '', snd: s.snd !== false, vox: s.vox !== false, gun: !!(G.ScanDev && G.ScanDev.gun()), print: json(PRN).mode === 'one' ? 'one' : 'all', cam: !!c.on, days: String(c.keep), os: rate(r.os), otr: rate(r.ot) }; return D.dev;
    }
    function setDev(k, v) {
      var p = {};
      if (k === 'theme') G.TeamShell.setTheme(v);
      else if (k === 'name') { v = String(v).trim(); if (!v) return false; p = stn(); if (!p.id) p.id = 's-' + G.ScanCore.uid().slice(0, 13); p.name = v; put(STN, JSON.stringify(p)); }
      else if (k === 'snd' || k === 'vox') { p = json(SND); p = { snd: p.snd !== false, vox: p.vox !== false }; p[k] = v; put(SND, JSON.stringify(p)); }
      else if (k === 'gun') G.ScanDev.setGun(v);
      else if (k === 'print') { p = json(PRN); p.mode = v; put(PRN, JSON.stringify(p)); }
      else if (k === 'cam' || k === 'days') { if (o.demo && !stn().id) return false; p = cam(); if (k === 'cam') p.on = v; else p.keep = +v; put(camKey(), JSON.stringify(p)); }
      else if (k === 'os' || k === 'otr') { p = json(RATE); var f = k === 'os' ? 'os' : 'ot', n = String(v).replace(/,/g, '').trim(); if (n === '') delete p[f]; else p[f] = +n; put(RATE, JSON.stringify(p)); }
      D.dev[k] = v; return true;
    }

    /* ══ อีเมลทดสอบ ══ เข้ากล่องของทีมเอง ไม่ถึงผู้รับจริง */
    async function mailTest(u) {
      var x = { demo: o.demo }, p = await G.DailySend.call(u, { op: 'ping', token: o.demo ? '' : await db.token() }, x);
      var body = 'อีเมลนี้ส่งจากปุ่มส่งทดสอบในหน้าตั้งค่า ได้รับแล้วแปลว่าแอปส่งอีเมลสรุปรายวันได้ ผู้รับจริงยังไม่ได้รับฉบับนี้', h = '<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#1E293B;padding:20px"><p style="margin:0 0 8px;font-size:18px;font-weight:bold">ส่งอีเมลได้แล้ว</p><p style="margin:0">' + body + '</p></div>';
      await G.DailySend.call(u, { op: 'send', test: true, token: o.demo ? '' : await db.token(), date: o.today, subject: 'ทดสอบอีเมลสรุปรายวัน', html: h, text: body }, x); return p.from;
    }

    /* ══ ไฟล์สำรอง ══ ชุดเดียวกับที่สคริปต์เก็บใน Drive ทุกคืน · ส่วนไหนดึงไม่ได้ต้องบอก ไม่ปล่อยให้ไฟล์ขาดเงียบ ๆ */
    async function file() {
      var rows = await db.kvSince(0), miss = [], more = [['คลังของใช้', function () { return G.StoreDB.open(db); }], ['เติมน้ำมัน', fuel], ['ส่งมอบด่วน', function () { return G.PickupDB.open(db); }], ['คำขอแลกของ', function () { return G.TeamShop.open(db); }], ['ออเดอร์', scan]];
      for (var i = 0; i < more.length; i++) { try { rows = rows.concat((await more[i][1]().exportRows()) || []); } catch (e) { miss.push(more[i][0]); } }
      if (!rows.length) throw fail('แอปยังไม่มีข้อมูลให้สำรอง'); return { name: 'outbound-team-' + o.today + '.json', text: JSON.stringify(G.TeamSync.backupFile(rows, 'browser')), n: rows.length, miss: miss };
    }

    /* ══ กู้ออเดอร์จากไฟล์สำรอง ══ เติมเฉพาะที่หายไป ของที่มีอยู่ไม่เปลี่ยน · ส่งทีละ 500 แถว ใบก่อนประวัติ เน็ตหลุดกลางทางกดซ้ำได้ */
    var RANK = ['item', 'bar', 'label', 'ev', 'ord', 'note', 'pick', 'print', 'file', 'inv', 'invl', 'conf', 'demo'], part = function (r) { return RANK.indexOf(r.k.split('/')[1]); };
    function orders(t) {
      var f = null; try { f = JSON.parse(String(t || '').replace(/^\uFEFF/, '')); } catch (e) { f = null; } if (!f || f.kind !== 'outbound-team-backup' || !Array.isArray(f.rows)) throw fail('ไฟล์นี้ไม่ใช่ไฟล์สำรอง');
      var R = f.rows.filter(function (r) { return r && /^scan\//.test(r.k) && part(r) >= 0 && Array.isArray(r.v); }).sort(function (a, b) { return part(a) - part(b); }), demo = R.some(function (r) { return r.k === 'scan/demo'; });
      if (!R.length) throw fail('ไฟล์นี้ยังไม่มีออเดอร์ เลือกไฟล์ที่ใหม่กว่านี้'); if (demo !== !!o.demo) throw fail(demo ? 'ไฟล์นี้มาจากโหมดซ้อม ใช้กับของจริงไม่ได้' : 'ไฟล์นี้เป็นของจริง โหมดซ้อมกู้ไม่ได้');
      return { rows: R, made: f.made, n: R.reduce(function (n, r) { return n + (r.k === 'scan/demo' ? Object.keys(r.v[0].L || {}).length : /^scan\/label\//.test(r.k) ? r.v.length : 0); }, 0) };
    }
    async function refill(f, dry, tell) {
      var q = [], sum = { item: 0, label: 0, ev: 0, ord: 0, more: 0 }; f.rows.forEach(function (r) { if (dry && !/^scan\/(item|label|demo)/.test(r.k)) return; for (var i = 0; i < r.v.length; i += 500) q.push({ k: r.k, v: r.v.slice(i, i + 500) }); });
      for (var i = 0; i < q.length; i++) { var x = await scan().restore([q[i]], dry); Object.keys(sum).forEach(function (k) { sum[k] += x[k] || 0; }); if (tell) tell(Math.round((i + 1) * 100 / q.length)); } return sum;
    }

    return { orders: orders, refill: refill, D: D, load: load, reload: reload, save: save, note: note, log: function () { return log; }, text: text, rem: rem, link: { url: url, words: words, mine: function (k) { return !!codeOf(k); }, set: setLink }, dev: { read: readDev, set: setDev }, mailTest: mailTest, file: file };
  }

  G.SetupIo = { create: create, K: K };
})(typeof window !== 'undefined' ? window : globalThis);
