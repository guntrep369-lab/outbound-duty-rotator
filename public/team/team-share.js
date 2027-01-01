/**
 * @file team-share.js — หน้าให้คนนอก (roster/hr.html, shiftlog/logis.html, skill/view.html) อ่านจากแอปทีม
 *
 * คนนอกไม่มีบัญชีทีม จึงเรียกฟังก์ชันในฐานตรง ๆ ด้วยรหัสที่หัวหน้าตั้งไว้ (แท็บตั้งค่าในแอปทีม)
 *   team_share_hr(p_token)    → {app:'roster', hr:true, at, data}        ตารางกะแบบ HR (ไม่มี KPI / สมุดกะ)
 *   team_share_logis(p_token) → {app:'roster', view:true, at, shiftDefs, items}  ออเดอร์ติดปัญหา
 *   team_share_skill(p_token) → {app:'skill', at, people, cfg, log}          พาสปอร์ตทักษะของน้อง
 *   fuel_share_hr(p_token, p_from, p_to) → {now, cfg, people, holidays, recs}  เติมน้ำมัน (รหัส HR ชุดเดียวกับ hr) · opt.args = {p_from, p_to}
 *   pickup_link_open(p_token) → {exp, made, rec, urls}                      หลักฐานส่งมอบ 1 คัน (pickup/proof.html · รหัสสุ่มต่อลิงก์ ไม่ใช่รหัสที่หัวหน้าตั้ง)
 *   scan_clip_open(p_token, p) → {car, so, exp, c}                         คลิปแพ็กของ 1 ออเดอร์ (scan/clip.html · รหัสสุ่มต่อออเดอร์ · opt.args = {p: {seen}})
 *   scan_see(p_token, p) → {now, trucks, res}                             สถานะของเลขที่วางมา (orders/check.html · รหัสที่หัวหน้าสร้างในหน้าออเดอร์ · opt.args = {p: {codes}})
 * ฐานเช็ครหัสกับค่าแฮชเอง (supabase/team.sql) — หน้าเว็บนี้ไม่รู้รหัสจริงของใคร
 * ใช้แค่ publishable key ใน team-config.js (ค่าที่ใส่หน้าเว็บได้) ไม่ต้องโหลด supabase-js
 *
 * ต้องโหลด team-config.js + team-db.js ก่อน · เปิดเป็น window.TeamShare
 *   ready()  ตั้งแอปทีมไว้แล้วหรือยัง (โหมดซ้อม / ยังไม่ตั้ง = ใช้ไม่ได้)
 *   call('hr' | 'logis' | 'skill' | 'fuel' | 'pickup' | 'clip' | 'see', token, {timeoutMs, args}) → Promise<คำตอบ> · ผิด = throw Error ข้อความไทย
 */
(function (G) {
  'use strict';

  function fail(msg) { var e = new Error(msg); e.team = true; return e; }
  function cfg() { return G.TEAM_CONFIG || {}; }
  function ready() {
    if (/[?&]team=demo\b/.test((G.location && G.location.search) || '')) return false;
    return !!(G.TeamDB && G.TeamDB.configured(cfg()));
  }

  async function call(kind, token, opt) {
    var FN = { hr: 'team_share_hr', logis: 'team_share_logis', skill: 'team_share_skill', fuel: 'fuel_share_hr', pickup: 'pickup_link_open', clip: 'scan_clip_open', see: 'scan_see' };
    if (!Object.prototype.hasOwnProperty.call(FN, kind)) throw fail('ไม่รู้จักหน้านี้');
    if (!ready()) throw fail('โหมดซ้อม — หน้านี้เปิดได้เฉพาะตอนต่อแอปทีมจริง');
    var c = cfg(), ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, (opt && opt.timeoutMs) || 60000) : 0;
    var resp, body = null;
    try {
      var body0 = { p_token: String(token == null ? '' : token) }, a = (opt && opt.args) || {};
      Object.keys(a).forEach(function (k) { if (k !== 'p_token') body0[k] = a[k]; });
      resp = await fetch(c.url.replace(/\/$/, '') + '/rest/v1/rpc/' + FN[kind], {
        method: 'POST',
        headers: { apikey: c.anonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify(body0),
        signal: ctrl ? ctrl.signal : undefined,
      });
      try { body = await resp.json(); } catch (e) { body = null; }
    } catch (e) {
      throw fail(e && e.name === 'AbortError' ? 'แอปทีมตอบช้าเกินไป ลองใหม่อีกครั้ง' : 'ต่อเน็ตไม่ได้ ลองใหม่อีกครั้ง');
    } finally { clearTimeout(timer); }
    if (!resp.ok) throw fail(G.TeamDB.thai((body && (body.message || body.msg)) || ('แอปทีมไม่ตอบ (' + resp.status + ')')));
    return body;
  }

  G.TeamShare = { ready: ready, call: call };
})(typeof window !== 'undefined' ? window : globalThis);
