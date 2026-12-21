/**
 * @file wms-stocktake.js — นับสต๊อกใหญ่ (นับทั้งคลังเป็นรอบ ๆ)
 *
 * ใช้ร่วมกันสองหน้า: หน้าหัวหน้า (public/stocktake/index.html) กับหน้ากรอกบนมือถือ
 * (public/stocktake/count.html) ไฟล์นี้ไม่ยิงเน็ตและไม่แตะ localStorage เอง มีแต่การคิด
 * หน้าเว็บเป็นคนเก็บและส่ง เทสต์จึงเรียกทุกฟังก์ชันได้ตรง ๆ
 *
 * ข้อมูลเก็บในชีตของ apps-script/stocktake-api.gs ยอดตั้งต้นคิดจากสมุดด้วยกติกาเดียวกับ
 * tx-api.gs (balances_) จากคำตอบ tx-fifo ตัวเลขจึงตรงกับหน้าสต๊อกราย Location ทุกกอง
 *
 * โหลดเป็น classic script เปิดเป็น window.WmsStocktake
 */
(function () {
  'use strict';

  /* ลำดับโซนตอนแสดง: แร็คก่อน แล้วพื้น A–D ชั้นวาง S จุดพิเศษ ที่เหลืออยู่ท้าย */
  var ZONES = ['R', 'A', 'B', 'C', 'D', 'S', 'QA', 'IQA', 'RIB'];
  var OTHER = 'อื่นๆ';
  var SKIP = '-';            // ค่าทีมของแถวที่ไม่นับรอบนี้
  /* R1-03-02 = แร็ค 1 ช่อง 03 ชั้น 02 · A-01-05 = พื้นโซน A แถว 01 ตำแหน่ง 05 · S-02-01 = ชั้นวาง */
  var LOC_RE = /^([A-Z]+)(\d*)-(\d+)-(\d+)(?:-(\d+))?$/;
  var SPECIAL = ['QA', 'IQA', 'RIB'];
  var AUDIT_MIN = 20;        // Audit ต้องสุ่มอย่างน้อยกี่ % ของโลในแต่ละแถว (ผู้ใช้เลือก 20%)

  function up(v) { return String(v == null ? '' : v).trim().toUpperCase(); }

  /**
   * ค่าที่ใช้เทียบ LOT / PO / SKU ที่คนพิมพ์: ช่องว่างซ้อนเหลือช่องเดียว เลขล้วนตัด 0 นำหน้า
   * LOT 08 กับ 8 คือ LOT เดียวกัน ถ้าไม่ตัด ของที่นับถูกจะกลายเป็น LOT ผิด
   */
  function norm(v) { return up(v).replace(/\s+/g, ' ').replace(/^0+(?=\d)/, ''); }

  /**
   * PO ที่ลง -01 -26 ต่อท้าย (วันที่รับเข้าคลัง) คือ PO เดียวกันที่ทยอยรับ (ผู้ใช้ยืนยัน 2026-11-04 กติกาเดียวกับ WmsFifo.basePo)
   * คนนับพิมพ์แค่เลขหลักก็ได้ จึงเทียบ PO ด้วยเลขหลักเสมอ · poBase = เลขหลักตามที่พิมพ์ (ไว้แสดง)  poKey = ค่าที่ใช้เทียบ
   */
  var PO_DAY = /^(\d{6,})-\d{1,2}$/;
  function poBase(v) { var s = String(v == null ? '' : v).trim(), m = PO_DAY.exec(s); return m ? m[1] : s; }
  function poKey(v) { return norm(poBase(v)); }

  function round3(n) { return Math.round(n * 1000) / 1000; }

  /* ── Location ─────────────────────────────────────────────────────────── */

  /**
   * แยก Location เป็นโซน แถว และชั้น
   *   zone  = โซนใหญ่ (R, A, B, …) ใช้จัดกลุ่มตอนแบ่งทีม
   *   group = แถว หน่วยที่แบ่งให้ทีม (R1, A-01, S-02) — เดินนับจบแถวเดียวได้ในรอบเดียว
   *   level = ชั้นของแร็ค (เลขชุดท้าย) ใช้บอกจุดที่มีปัญหาบ่อยในขั้นวิเคราะห์
   */
  function parseLoc(loc) {
    var u = up(loc), m = LOC_RE.exec(u);
    if (m) {
      var letters = m[1], n = m[2];
      if (letters === 'R' && n) return { zone: 'R', group: 'R' + (+n), level: +m[4] };
      if (!n) return { zone: letters, group: letters + '-' + m[3], level: m[5] ? +m[5] : 0 };
      return { zone: letters + n, group: letters + n + '-' + m[3], level: m[5] ? +m[5] : 0 };
    }
    if (SPECIAL.indexOf(u) !== -1) return { zone: u, group: u, level: 0 };
    return { zone: OTHER, group: OTHER, level: 0 };
  }

  /** ชื่อ Location ที่เป็นที่เก็บจริง (ไม่ใช่ชื่อพิมพ์ผิดที่ใช้ครั้งสองครั้งในสมุด) */
  function isRealLoc(loc) {
    var u = up(loc);
    return LOC_RE.test(u) || SPECIAL.indexOf(u) !== -1;
  }

  function zoneRank(z) {
    var i = ZONES.indexOf(z);
    if (i !== -1) return i;
    return z === OTHER ? 99 : 50;
  }

  /** เทียบแบบเลขในชื่อเป็นตัวเลข: R2 มาก่อน R10, A-02 มาก่อน A-10 */
  function natCmp(a, b) {
    var x = up(a).match(/\d+|\D+/g) || [], y = up(b).match(/\d+|\D+/g) || [];
    for (var i = 0; i < Math.min(x.length, y.length); i++) {
      if (x[i] === y[i]) continue;
      var nx = /^\d/.test(x[i]), ny = /^\d/.test(y[i]);
      if (nx && ny) return (+x[i] - +y[i]) || (x[i].length - y[i].length);
      return x[i] < y[i] ? -1 : 1;
    }
    return x.length - y.length;
  }

  function locCmp(a, b) {
    var pa = parseLoc(a), pb = parseLoc(b);
    return (zoneRank(pa.zone) - zoneRank(pb.zone)) || natCmp(pa.zone, pb.zone) || natCmp(a, b);
  }

  function groupCmp(a, b) {
    var za = zoneOfGroup(a), zb = zoneOfGroup(b);
    return (zoneRank(za) - zoneRank(zb)) || natCmp(za, zb) || natCmp(a, b);
  }

  /** โซนของแถว (R1 → R, A-01 → A) */
  function zoneOfGroup(g) {
    var u = up(g);
    if (u === OTHER || SPECIAL.indexOf(u) !== -1) return u;
    var m = /^R(\d+)$/.exec(u);
    if (m || isHiGroup(u)) return 'R';
    m = /^([A-Z]+\d*)-\d+$/.exec(u);
    return m ? m[1] : OTHER;
  }

  /* ── แร็คแยกชั้นบน ───────────────────────────────────────────────────
   * ทีมที่ไม่มีรถยกขึ้นชั้นสูงไม่ได้ หัวหน้าเลือกแยกชั้นบนของทุกแร็คเป็นอีกแถว ให้ทีมรถยกนับ
   * แถวชั้นบนชื่อ "R1 บน" ชั้นล่างยังเป็น "R1" ทีมยังได้งานเป็นแถวแบบเดิม (ให้ทีมเดียวทั้งสองแถวก็ได้)
   * ชื่อแถวของแต่ละโลบันทึกในแท็บ Location ของรอบ หน้ากรอกกับสคริปต์ใช้ตามนั้น ไม่ต้องรู้ว่าตัดที่ชั้นไหน
   * ทีมรถยก = ทีม Inventory รอบ 1 ที่ได้แถวชั้นบน (ไม่เก็บแยก) รอบ 2/3 ส่งโลชั้นบนให้ทีมพวกนี้เท่านั้น */
  var HI_TAG = ' บน';
  var HI_DEF = 3;            // ค่าเริ่มต้น: ชั้น 3 ขึ้นไปเป็นชั้นบน (แร็ค 4 ชั้น ทีมเดินนับชั้น 1–2)
  var HI_RE = /^R\d+ บน$/;

  function isHiGroup(g) { return HI_RE.test(up(g)); }

  /** แถวชั้นบน → แถวเดิมของแร็ค (R1 บน → R1) แถวอื่นคืนตามเดิม */
  function baseGroup(g) { var u = up(g); return HI_RE.test(u) ? u.slice(0, -HI_TAG.length) : u; }

  /** แถวของโล เมื่อแยกชั้นบนตั้งแต่ชั้น hi (0 = ไม่แยก ได้แถวตาม parseLoc) */
  function groupOf(loc, hi) {
    var p = parseLoc(loc);
    return hi > 1 && p.zone === 'R' && p.level >= hi ? p.group + HI_TAG : p.group;
  }

  /* โลในรายการ: {loc, group} · [loc, group] (หน้ากรอก) · [loc, zone, group, ที่มา] (แท็บ Location) */
  function locItem(l) { return Array.isArray(l) ? { loc: l[0], group: l.length >= 4 ? l[2] : l[1] } : (l || {}); }

  /** ชั้นแรกของชั้นบนที่รายการโลใช้อยู่ (ชั้นต่ำสุดของโลที่อยู่แถวชั้นบน) 0 = ไม่ได้แยก · locList = [{loc, group}] หรือ [[loc, group]] */
  function hiOf(locList) {
    var hi = 0;
    (locList || []).forEach(function (x) {
      var l = locItem(x);
      if (!isHiGroup(l.group)) return;
      var lv = parseLoc(l.loc).level;
      if (lv > 1 && (!hi || lv < hi)) hi = lv;
    });
    return hi;
  }

  /** หาแถวของโล: แถวที่บันทึกไว้ในรายการโลก่อน โลนอกรายการคิดจากชื่อ แยกชั้นบนแบบเดียวกับรายการ */
  function grouper(locList) {
    var map = {}, list = (locList || []).map(locItem), hi = hiOf(list);
    list.forEach(function (l) { var u = up(l.loc); if (u && l.group) map[u] = up(l.group); });
    return function (loc) { var u = up(loc); return map[u] || groupOf(u, hi); };
  }

  /** ทีมรถยก {รหัสทีม: 1} = ทีม Inventory รอบ 1 ที่ได้แถวชั้นบน · ไม่ได้แยกชั้นบน = {} (ทุกทีมนับได้ทุกชั้น) */
  function liftTeams(teams) {
    var out = {};
    teamsOf(teams, 1).forEach(function (t) {
      if (t.kind !== 'Audit' && (t.zones || []).some(isHiGroup)) out[t.id] = 1;
    });
    return out;
  }

  /* ── ยอดตั้งต้นจากสมุด ───────────────────────────────────────────────── */

  /**
   * คิดยอดในสมุดราย Location × SKU × LOT × PO จากคำตอบ tx-fifo ด้วยกติกาเดียวกับ tx-api.gs balances_
   *   เข้า = แถวที่มี Location รับ (ทุกประเภท)
   *   ออก  = แถวเบิก / ขายที่มี Location เบิก (tx-fifo ใส่ Location เบิกให้เฉพาะแถวพวกนี้อยู่แล้ว)
   *   เปิดขาย = Status ของแถวเข้าล่าสุดของกองนั้น
   * กองที่ยอดเป็น 0 ไม่ส่ง (เหมือนหน้าสต๊อกราย Location) กองติดลบส่ง เพราะเป็นตัวเลขที่ต้องเทียบเหมือนกัน
   *
   * supOf(po) → ชื่อ Supplier (ส่ง WmsSup เข้ามา) ไม่ส่ง = ไม่รู้ชื่อ
   * @returns {{piles: Array, skus: Array, pos: Array, locs: Array, lastRow: number, lastDate: string}}
   *   piles = [[Location, SKU, SKU เต็ม, ชื่อ, LOT, PO, ยอด, เปิดขาย 0/1]]
   *   pos   = [[PO, Supplier, [SKU เต็มที่เคยรับ], [LOT ที่เคยรับ], วันรับแรก yyyy-mm-dd]] ไม่มียอด ส่งไปหน้ากรอกได้
   *           วันรับแรกใช้บอกปีของ LOT (WmsFifo.lotMonth) กติกาเดียวกับ WmsFifo.anchors ระดับ PO ไม่รู้ = ''
   *   locs  = [{loc, piles, rows}] ทุก Location ที่เคยมีในสมุด
   */
  function baseline(fifo, supOf) {
    var f = fifo || {};
    var skus = f.skus || [], pos = f.pos || [], locs = f.locs || [];
    var piles = {}, order = [], lastRow = 0, used = {};
    /* PO ไหนเคยรับ SKU / LOT อะไร (ทุกแถวที่มี PO นั้น ไม่สนยอด) ให้หน้ากรอกเตือนตอนไม่เข้ากัน */
    var poSku = {}, poLot = {};
    var cg = {}, cq = f.cq || [], poDay = {}, poQ = {};
    (f.cgr || []).forEach(function (c) { cg[c[0]] = c[1]; });
    function cqOf(row) {
      for (var i = 0; i < cq.length; i++) if (row >= cq[i][1] && row <= cq[i][2]) return cq[i][0];
      return '';
    }
    function early(m, k, d) { if (d && (!m[k] || d < m[k])) m[k] = d; }
    (f.rows || []).forEach(function (r) {
      var row = r[0], s = r[1], lot = r[2], po = r[3], from = r[4], to = r[5], qty = +r[6] || 0, flag = r[9] || 0;
      if (row > lastRow) lastRow = row;
      if (po !== null && po !== undefined && po >= 0) {
        (poSku[po] = poSku[po] || {})[s] = 1;
        var lt = lot === null || lot === undefined ? '' : String(lot).trim();
        if (lt) (poLot[po] = poLot[po] || {})[up(lt)] = lt;
        if (to >= 0) {
          var d = flag & 2 ? (r[8] >= 0 && (f.days || [])[r[8]]) || '' : flag & 4 ? cg[row] || '' : '';
          if (d) early(poDay, po, d);
          else if (flag & 4) early(poQ, po, cqOf(row));
        }
      }
      function at(loc) {
        var k = s + '|' + up(lot) + '|' + po + '|' + loc;
        if (!piles[k]) { piles[k] = { s: s, lot: lot, po: po, loc: loc, qty: 0, open: 0 }; order.push(k); }
        used[loc] = (used[loc] || 0) + 1;
        return piles[k];
      }
      if (to >= 0) { var a = at(to); a.qty += qty; a.open = flag & 1 ? 1 : 0; }
      if (from >= 0) at(from).qty -= qty;
    });
    var count = {};
    var out = [];
    order.forEach(function (k) {
      var p = piles[k], q = round3(p.qty);
      if (!q) return;
      var sk = skus[p.s] || ['', '', ''];
      var loc = locs[p.loc];
      count[p.loc] = (count[p.loc] || 0) + 1;
      out.push([up(loc), sk[0], sk[1], sk[2], p.lot === null || p.lot === undefined ? '' : String(p.lot), pos[p.po] || '', q, p.open]);
    });
    out.sort(function (a, b) { return locCmp(a[0], b[0]) || natCmp(a[2], b[2]) || natCmp(a[4], b[4]) || natCmp(a[5], b[5]); });
    return {
      piles: out,
      skus: skus.filter(function (s) { return s && s[1]; }).map(function (s) { return [s[0] || '', s[1], s[2] || '']; }),
      pos: pos.map(function (p, i) {
        if (!p) return null;
        var sk = Object.keys(poSku[i] || {}).map(function (s) { return (skus[s] || [])[1] || (skus[s] || [])[0] || ''; })
          .filter(function (x) { return x; }).sort(natCmp);
        var lt = Object.keys(poLot[i] || {}).map(function (k) { return poLot[i][k]; }).sort(natCmp);
        return [p, supOf ? supOf(p) || '' : '', sk, lt, poDay[i] || poQ[i] || ''];
      }).filter(function (p) { return p; }),
      locs: locs.map(function (l, i) { return { loc: up(l), piles: count[i] || 0, rows: used[i] || 0 }; }),
      lastRow: lastRow,
      lastDate: f.last || '',
    };
  }

  /**
   * เช็คสมุดก่อนดึงยอดตั้งต้น: สำเนา IMPORTRANGE ที่พังครึ่งเดียวยังตอบมาเหมือนปกติ แต่แถวหายเป็นก้อน
   * ยอดตั้งต้นจะขาด แล้วเกือบทุกโลขึ้นว่าของเกิน · ดูจากเลขแถวที่ tx-fifo ส่งมา ไม่ต้องแก้สคริปต์สมุด
   * o = {cutoff: 'yyyy-MM-dd HH:mm', prevRow: แถวสุดท้ายของยอดชุดก่อนในรอบเดียวกัน (0 = ยังไม่เคยดึง)}
   * คืน {stop, ask, info}  stop = ห้ามดึง  ask = ถามหัวหน้าก่อนดึง  (ข้อความภาษาไทย)
   */
  var LEDGER = { top: 100, gap: 500, staleDays: 2, nearEnd: 200 };
  function ledgerCheck(fifo, o) {
    o = o || {};
    var f = fifo || {}, stop = [], ask = [];
    var num = function (n) { return Number(n).toLocaleString('en-US'); };
    var dm = function (s) { return String(s).slice(8, 10) + '/' + String(s).slice(5, 7); };
    var nums = (f.rows || []).map(function (r) { return +r[0] || 0; }).filter(function (n) { return n > 0; })
      .sort(function (a, b) { return a - b; });
    var info = { rows: nums.length, first: nums[0] || 0, lastRow: nums.length ? nums[nums.length - 1] : 0,
      lastDate: f.last || '', end: (f.sheet && f.sheet.end) || 0, gap: null };
    if (!nums.length) {
      stop.push('สมุดไม่มีแถวเลย — สำเนา IMPORTRANGE อาจพังทั้งแท็บ');
      return { stop: stop, ask: ask, info: info };
    }
    if (info.first > LEDGER.top) stop.push('แถวต้นสมุดหาย: แถวแรกที่อ่านได้คือแถว ' + num(info.first) + ' — สูตร IMPORTRANGE ช่วงบนน่าจะพัง');
    for (var i = 1; i < nums.length; i++) {
      var g = nums[i] - nums[i - 1] - 1;
      if (g >= LEDGER.gap && (!info.gap || g > info.gap.n)) info.gap = { from: nums[i - 1] + 1, to: nums[i] - 1, n: g };
    }
    if (info.gap) stop.push('แถว ' + num(info.gap.from) + '–' + num(info.gap.to) + ' ว่างหมด (' + num(info.gap.n) + ' แถว) — สูตร IMPORTRANGE ช่วงกลางน่าจะพัง');
    if (o.prevRow && info.lastRow < o.prevRow) {
      stop.push('สมุดสั้นลง: ยอดชุดก่อนอ่านถึงแถว ' + num(o.prevRow) + ' ครั้งนี้อ่านได้ถึงแถว ' + num(info.lastRow) + ' — แถวท้ายสมุดหาย');
    }
    var cut = String(o.cutoff || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(cut)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(info.lastDate)) ask.push('ไม่เจอรายการขายที่มีวันที่ในสมุดเลย — สำเนาอาจไม่อัปเดต');
      else {
        var day = function (s) { return Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86400000; };
        var gapDays = day(cut) - day(info.lastDate);
        if (gapDays > LEDGER.staleDays) {
          ask.push('รายการขายล่าสุดในสมุดคือ ' + dm(info.lastDate) + ' แต่ตัดยอด ' + dm(cut) + ' (ห่าง ' + gapDays + ' วัน) — สำเนาอาจไม่อัปเดต หรือช่วงล่างของสูตร IMPORTRANGE พัง');
        }
      }
    }
    if (info.end && info.lastRow <= info.end && info.end - info.lastRow < LEDGER.nearEnd) {
      ask.push('สำเนาดึงถึงแถว ' + num(info.end) + ' ตอนนี้ใช้ถึงแถว ' + num(info.lastRow) + ' แล้ว — แถวใหม่เกินแถว ' + num(info.end) + ' จะไม่เข้ามา ขยายช่วงในสูตรก่อน');
    }
    return { stop: stop, ask: ask, info: info };
  }

  /**
   * เช็คสมุดก่อนวันนับ (ผู้ใช้สั่ง 2026-12-03 "ทำ 3"): ของที่เพี้ยนในสมุดตั้งแต่ก่อนนับ จะกลายเป็นขาด / เกินปลอมตอนวิเคราะห์
   * แก้ในสมุดให้เสร็จก่อนดึงยอดตั้งต้น ผลวิเคราะห์จะเหลือแต่ส่วนต่างที่เกิดจากของจริง · อ่านจาก tx-fifo ชุดเดียวกับตอนดึงยอด
   *   neg   ยอดติดลบ: ขาย / ย้ายออกเกินของที่มี บอกแถวที่ทำให้ติดลบ (ครั้งล่าสุดที่ยอดลงต่ำกว่า 0)
   *   ghost ชื่อโลไม่มีในผัง: ไม่มีใครเดินไปนับ ของขึ้นขาดที่นี่ เกินที่โลจริง
   *   row   แถวที่ไม่เข้ายอด: จำนวนว่าง / พิมพ์เป็นข้อความ (fifo.bq จาก tx-api.gs รุ่นใหม่) / ไม่มี Location
   *   code  LOT / PO ว่างหรือ 0: คนนับอ่านจากป้ายได้แต่สมุดไม่มี จะขึ้น LOT/PO ผิด
   *   iqa   ของค้างที่ IQA: ที่พักของรอตรวจ ตรวจผ่านแล้วต้องโอนออก
   * o = {skip: [แถวที่ไม่นับรอบนี้]} กองในแถวพวกนี้ไม่ต้องเช็ค (ไม่มีใครนับ ยกยอดสมุด)
   * @returns {{groups: Array<{key, label, level, fix, items}>, bad, warn, info, rows, qty}} qty = สมุดส่งแถวจำนวนผิดมาให้เช็ค
   *   item = {loc, sku, long, name, lot, po, qty, why, rows: [เลขแถว], more: แถวที่ไม่ได้ใส่}
   */
  var READY = [
    { key: 'neg', label: 'ยอดติดลบ', level: 'bad', fix: 'แถวนี้ขาย / ย้ายออกเกินของที่มี มักพิมพ์ Location / LOT / PO ผิด แก้ให้ตรงกองที่ของออกจริง' },
    { key: 'ghost', label: 'ชื่อโลไม่มีในผัง', level: 'bad', fix: 'ไม่มีใครเดินไปนับโลนี้ ของจะขึ้นขาดที่นี่ และเกินที่โลจริง แก้ชื่อ Location ในแถวให้ถูก' },
    { key: 'row', label: 'แถวที่ไม่เข้ายอด', level: 'bad', fix: 'สมุดคิดยอดแถวนี้ไม่ได้ ยอดตั้งต้นจะขาดไปเท่าแถวนี้ เติมจำนวน / Location ให้ครบ' },
    { key: 'code', label: 'LOT / PO ว่างหรือ 0', level: 'warn', fix: 'คนนับอ่าน LOT / PO จากป้ายได้ แต่สมุดไม่มี จะขึ้น LOT/PO ผิด เติมจากป้ายหรือใบรับก่อนวันนับ' },
    { key: 'iqa', label: 'ของค้างที่ IQA', level: 'info', fix: 'IQA เป็นที่พักของรอตรวจ เดินดูว่าของยังอยู่จริงไหม ตรวจผ่านแล้วต้องมีใบโอนออก' },
  ];
  var READY_ROWS = 5;   // เลขแถวต่อรายการที่แสดง ที่เหลือบอกเป็นจำนวน

  function readyCheck(fifo, o) {
    var f = fifo || {}, opt = o || {};
    var skus = f.skus || [], pos = f.pos || [], locs = f.locs || [];
    var skip = {};
    (opt.skip || []).forEach(function (g) { skip[up(g)] = 1; });
    var by = {};
    READY.forEach(function (g) { by[g.key] = []; });
    var piles = {}, order = [], bq = {};
    (f.bq || []).forEach(function (b) { bq[b[0]] = b[1]; });
    function str(v) { return v === null || v === undefined ? '' : String(v); }
    function rowList(list) { return { rows: list.slice(-READY_ROWS), more: Math.max(0, list.length - READY_ROWS) }; }
    function head(si, lot, poi, loc) {
      var sk = skus[si] || ['', '', ''];
      return { loc: str(loc), sku: str(sk[0] || sk[1]), long: str(sk[1] || sk[0]), name: str(sk[2]), lot: str(lot), po: str(pos[poi]) };
    }
    (f.rows || []).forEach(function (r) {
      var row = r[0], si = r[1], lot = r[2], poi = r[3], from = r[4], to = r[5], qty = r[6], t = r[7];
      var n = typeof qty === 'number' && isFinite(qty) ? qty : NaN;
      var raw = bq[row];
      var why = raw !== undefined ? (str(raw).trim() ? 'จำนวน "' + str(raw).trim() + '" ไม่ใช่ตัวเลข' : 'จำนวนว่าง')
        : isNaN(n) ? 'จำนวน' + (str(qty).trim() ? ' "' + str(qty) + '" อ่านไม่ออก' : 'ว่าง')
        : t > 0 && from < 0 ? 'ไม่มี Location เบิก' : !t && to < 0 ? 'ไม่มี Location รับ' : '';
      if (why) {
        var at = locs[to >= 0 ? to : from];
        if (at && skip[up(parseLoc(at).group)]) return;
        by.row.push(Object.assign(head(si, lot, poi, at), { qty: null, why: why, rows: [row], more: 0 }));
        return;
      }
      function pile(li) {
        var k = si + '|' + up(lot) + '|' + poi + '|' + li;
        if (!piles[k]) { piles[k] = { si: si, lot: lot, poi: poi, li: li, qty: 0, all: [], ins: [], dip: 0 }; order.push(k); }
        return piles[k];
      }
      if (to >= 0) { var a = pile(to); a.qty = round3(a.qty + n); a.all.push(row); a.ins.push(row); }
      if (from >= 0) {
        var b = pile(from), before = b.qty;
        b.qty = round3(b.qty - n);
        b.all.push(row);
        if (before >= 0 && b.qty < 0) b.dip = row;
      }
    });
    order.forEach(function (k) {
      var p = piles[k], q = round3(p.qty);
      if (!q) return;
      var loc = locs[p.li], u = up(loc);
      if (skip[up(parseLoc(u).group)]) return;
      var h = function (list) { return Object.assign(head(p.si, p.lot, p.poi, loc), { qty: q, why: '' }, rowList(list)); };
      if (!isRealLoc(u)) { by.ghost.push(h(p.all)); return; }
      if (q < 0) { by.neg.push(h(p.dip ? [p.dip] : p.all)); return; }
      if (unknownCode(p.lot) || unknownCode(pos[p.poi])) by.code.push(h(p.ins));
      if (u === 'IQA') by.iqa.push(h(p.ins));
    });
    var cmp = function (a, b) { return locCmp(a.loc, b.loc) || natCmp(a.sku, b.sku) || natCmp(a.lot, b.lot) || ((a.rows[0] || 0) - (b.rows[0] || 0)); };
    by.row.sort(function (a, b) { return a.rows[0] - b.rows[0]; });
    ['neg', 'ghost', 'code', 'iqa'].forEach(function (g) { by[g].sort(cmp); });
    var out = { groups: READY.map(function (g) { return Object.assign({}, g, { items: by[g.key] }); }), bad: 0, warn: 0, info: 0, rows: (f.rows || []).length, qty: !!f.bq };
    out.groups.forEach(function (g) { out[g.level] += g.items.length; });
    return out;
  }

  /** ผลเช็คสมุด → ชีต Excel ให้ทีมเอาไปไล่แก้ในสมุด */
  function readySheet(res) {
    var aoa = [['เรื่อง', 'Location', 'SKU', 'SKU เต็ม', 'ชื่อสินค้า', 'LOT', 'PO', 'ยอดในสมุด', 'แถวในสมุด', 'ต้องแก้ยังไง']];
    ((res && res.groups) || []).forEach(function (g) {
      g.items.forEach(function (i) {
        aoa.push([g.label, i.loc, i.sku, i.long, i.name, i.lot, i.po, i.qty === null ? i.why : i.qty,
          i.rows.join(', ') + (i.more ? ' (+' + i.more + ' แถว)' : ''), g.fix]);
      });
    });
    return { name: 'เช็คสมุดก่อนนับ', aoa: aoa, cols: [18, 12, 12, 16, 30, 7, 14, 10, 18, 60] };
  }

  /**
   * มือถือคนนับที่หัวหน้าควรรู้ก่อนปิดรับนับ (ผลนับที่ค้างในเครื่องหัวหน้ามองไม่เห็น ปิดรับไปแล้วโลนั้นขึ้นว่ายังไม่นับ)
   * devices = [{device, who, team, pass, pend, old, at}] จากสคริปต์ ทุกครั้งที่มือถือติดต่อมาบอกว่ายังค้างส่งกี่แถว
   *   at = เวลาเซิร์ฟเวอร์ (ms) ที่ติดต่อล่าสุด  old = แถวที่ค้างนานสุดกี่นาที (ตอนติดต่อ)
   * o = {pass, quiet: นาที}  คืน {stuck, quiet}
   *   stuck = ติดต่อล่าสุดยังค้างส่ง (ส่งไม่ผ่าน หรือเน็ตหลุดก่อนส่งครบ)
   *   quiet = ติดต่อล่าสุดส่งครบแล้ว แต่เงียบไปเกิน quiet นาที ถ้าหลังจากนั้นยังนับต่อแบบไม่มีเน็ต แถวจะค้างอยู่ในเครื่อง
   */
  function deviceWatch(devices, now, o) {
    o = o || {};
    var quietMin = o.quiet === undefined ? 15 : o.quiet;
    var list = (devices || []).filter(function (d) { return d && d.device && (!o.pass || +d.pass === +o.pass); })
      .map(function (d) {
        return { device: d.device, who: d.who || '', team: d.team || '', pend: +d.pend || 0, old: +d.old || 0, at: +d.at || 0,
          min: d.at ? Math.max(0, Math.floor((now - d.at) / MIN_MS)) : null };
      });
    var byAt = function (a, b) { return a.at - b.at; };
    return {
      stuck: list.filter(function (d) { return d.pend > 0; }).sort(byAt),
      quiet: list.filter(function (d) { return !d.pend && d.min !== null && d.min >= quietMin; }).sort(byAt),
    };
  }

  /**
   * รายการ Location ที่ต้องนับ
   *   - ทุกโลที่สมุดบอกว่ามีของ
   *   - โลที่เคยใช้ในสมุดแต่ตอนนี้ว่าง ถ้าชื่อเป็นที่เก็บจริง (ไปดูว่าว่างจริงไหม)
   *   - โลที่หัวหน้าวางเพิ่มเอง (extra) เช่น ช่องแร็คที่ไม่เคยลงสมุดเลย
   * ชื่อแปลกที่ว่างอยู่ (พิมพ์ผิดในสมุด) ไม่เอา ไม่งั้นคนนับต้องเดินหาโลที่ไม่มีจริง
   * opts.hi = แยกแร็คชั้นบนตั้งแต่ชั้นนี้ (groupOf) ไม่ใส่ = ไม่แยก
   * @returns {Array<{loc, zone, group, piles, src}>} เรียงตามทางเดิน
   */
  function locations(base, extra, opts) {
    var seen = {}, out = [], hi = (opts && +opts.hi) || 0;
    function add(loc, piles, src) {
      var u = up(loc);
      if (!u || seen[u]) return;
      seen[u] = 1;
      var p = parseLoc(u);
      out.push({ loc: u, zone: p.zone, group: groupOf(u, hi), piles: piles, src: src });
    }
    ((base && base.locs) || []).forEach(function (l) {
      if (l.piles > 0) add(l.loc, l.piles, 'สมุด');
      else if (isRealLoc(l.loc)) add(l.loc, 0, 'สมุด (ว่าง)');
    });
    (extra || []).forEach(function (l) { add(l, 0, 'เพิ่มเอง'); });
    return out.sort(function (a, b) { return locCmp(a.loc, b.loc); });
  }

  /** Location ที่วางมา (หนึ่งบรรทัดหนึ่งโล หรือคั่นด้วยจุลภาค / แท็บ) */
  function parseLocList(text) {
    return String(text || '').split(/[\n\r\t,;]+/).map(up).filter(function (s) { return s && s.length <= 40 && !/\s{2,}/.test(s); });
  }

  /** จัดโลเป็นแถว → [{group, zone, locs:[...], n, piles}] เรียงตามทางเดิน */
  function groups(locList) {
    var by = {}, out = [];
    (locList || []).forEach(function (l) {
      var g = by[l.group];
      if (!g) { g = by[l.group] = { group: l.group, zone: l.zone, locs: [], n: 0, piles: 0 }; out.push(g); }
      g.locs.push(l.loc);
      g.n++;
      g.piles += l.piles || 0;
    });
    return out.sort(function (a, b) { return groupCmp(a.group, b.group); });
  }

  /**
   * แบ่งแถวให้ทีมแบบติดกันตามทางเดิน ให้แต่ละทีมได้จำนวนโลใกล้กัน
   * แถวติดกันอยู่ทีมเดียวกัน คนนับไม่ต้องเดินข้ามโซนไปมา
   * @returns {{[group]: teamId}}
   */
  function autoSplit(groupList, teamIds) {
    var out = {};
    var list = groupList || [], ids = teamIds || [];
    if (!ids.length) return out;
    var total = list.reduce(function (a, g) { return a + g.n; }, 0);
    var done = 0, t = 0;
    list.forEach(function (g) {
      /* ข้ามไปทีมถัดไปเมื่อใส่แถวนี้แล้วเกินเป้ามากกว่าหยุดก่อนเป้า ทีมสุดท้ายรับที่เหลือทั้งหมด */
      var target = total * (t + 1) / ids.length;
      if (t < ids.length - 1 && done > 0 && done + g.n - target > target - done) t++;
      out[g.group] = ids[t];
      done += g.n;
    });
    return out;
  }

  /* ── บันทึกนับ ────────────────────────────────────────────────────────── */

  /** แถวจากสคริปต์ (st-log / st-mine) → object ดูลำดับคอลัมน์ที่ logView_ ใน stocktake-api.gs */
  function fromRow(r) {
    return {
      row: r[0], at: r[1], pass: r[2], team: r[3], kind: r[4], who: r[5], loc: r[6], sku: r[7], long: r[8],
      lot: r[9], po: r[10], qty: r[11], type: r[12], ref: r[13], uid: r[14], clientAt: r[15],
    };
  }

  /**
   * แถวที่ยังมีผลอยู่ แก้กอง = แถวใหม่ชี้แถวเดิม (ref) ลบกอง = แถวยกเลิกชี้แถวเดิม
   * แถวไหนถูกแถวอื่นชี้ถึง แปลว่าถูกแทนแล้ว ที่เหลือคือของจริงตอนนี้ แถวในชีตไม่มีวันถูกลบ
   */
  function effective(entries) {
    var gone = {};
    (entries || []).forEach(function (e) { if (e.ref) gone[e.ref] = 1; });
    return (entries || []).filter(function (e) { return !gone[e.uid] && (e.type === 'นับ' || e.type === 'ว่าง'); });
  }

  /** วันเวลาไทยของ ms → {d: 'dd/mm/yyyy', t: 'HH:mm:ss', s: 'dd/mm HH:mm'} ไม่รู้เวลา = ช่องว่าง */
  function thaiTime(ms) {
    if (!(ms > 0)) return { d: '', t: '', s: '' };
    var x = new Date(ms + 7 * 3600000).toISOString();
    var d = x.slice(8, 10) + '/' + x.slice(5, 7);
    return { d: d + '/' + x.slice(0, 4), t: x.slice(11, 19), s: d + ' ' + x.slice(11, 16) };
  }

  /* ── หมายเหตุคนนับ (ผู้ใช้ขอ 2026-12-20: น้องอยากจดไว้ให้หัวหน้ารีเช็ค) ───────────────────────────
   * เก็บแท็บแยก (st-note) ไม่ปนแถวบันทึกนับ โลที่มีแค่หมายเหตุจึงไม่ถูกนับว่านับแล้ว ยอดไม่เปลี่ยน
   * แถวจากสคริปต์ [เวลา ms, รอบนับ, ทีม, ประเภท, คนจด, โล, ข้อความ, รหัส, แทนแถว] · ในเครื่อง = object ช่องเดียวกัน
   * แก้ = แถวใหม่ที่ชี้แถวเดิม · ลบ = แถวใหม่ข้อความว่างที่ชี้แถวเดิม */
  var NOTE_V = 12;      // สคริปต์รุ่นที่รับหมายเหตุ รุ่นเก่า = มือถือไม่ขึ้นปุ่ม
  var KEEP_V = 13;      // สคริปต์รุ่นที่ให้หัวหน้าเลือกใช้ผลวันแรกของโลที่ขยับ (st-day2-keep)
  var NOTE_MAX = 200;   // ตัวอักษรต่อหมายเหตุ
  function cNote(x) {
    if (Array.isArray(x)) {
      return { at: +x[0] || 0, pass: +x[1] || 1, team: String(x[2] || ''), kind: String(x[3] || ''), who: String(x[4] || ''),
        loc: up(x[5]), text: String(x[6] == null ? '' : x[6]).trim(), uid: String(x[7] || ''), ref: String(x[8] || ''), wait: false };
    }
    var o = x || {};
    return { at: +o.at || 0, pass: +o.pass || 1, team: String(o.team || ''), kind: String(o.kind || ''), who: String(o.who || ''),
      loc: up(o.loc), text: String(o.text == null ? '' : o.text).trim(), uid: String(o.uid || ''), ref: String(o.ref || ''), wait: !!o.wait };
  }
  /** หมายเหตุที่ยังใช้อยู่ (ตัดที่ถูกแก้ / ลบ / ซ้ำ) เรียงตามเวลา */
  function notesLive(list) {
    var seen = {}, gone = {};
    var all = (list || []).map(cNote).filter(function (n) {
      if (!n.uid || seen[n.uid]) return false;
      seen[n.uid] = 1;
      return true;
    });
    all.forEach(function (n) { if (n.ref) gone[n.ref] = 1; });
    return all.filter(function (n) { return !gone[n.uid] && n.text && n.loc; })
      .sort(function (a, b) { return a.at - b.at || locCmp(a.loc, b.loc); });
  }

  /** Excel แผ่นหมายเหตุคนนับ: ทุกครั้งที่จด (รวมที่แก้ / ลบไปแล้ว) teamName = {id: ชื่อ} */
  function notesSheet(list, teamName) {
    var T = teamName || {}, seen = {}, by = {};
    var all = (list || []).map(cNote).filter(function (n) {
      if (!n.uid || seen[n.uid]) return false;
      seen[n.uid] = 1;
      return true;
    }).sort(function (a, b) { return a.at - b.at; });
    all.forEach(function (n) { if (n.ref && !by[n.ref]) by[n.ref] = n; });
    var aoa = [['วันที่', 'เวลา', 'รอบนับ', 'ทีม', 'ประเภท', 'คนจด', 'Location', 'หมายเหตุ', 'สถานะตอนนี้', 'แก้ / ลบโดย', 'แก้ / ลบเมื่อ']];
    all.forEach(function (n) {
      if (!n.text) return;   // แถวลบ (ข้อความว่าง) ขึ้นในช่องสถานะของหมายเหตุที่ถูกลบแทน
      var tt = thaiTime(n.at), b = by[n.uid], bt = b ? thaiTime(b.at) : null;
      aoa.push([tt.d, tt.t, n.pass, T[n.team] || n.team, n.kind === 'Audit' ? 'บัญชี' : n.kind, n.who, n.loc, n.text,
        !b ? 'ใช้อยู่' : b.text ? 'ถูกแก้' : 'ถูกลบ', b ? b.who : '', bt ? bt.d + ' ' + bt.t : '']);
    });
    return { name: 'หมายเหตุคนนับ', aoa: aoa, cols: [11, 9, 7, 14, 8, 14, 12, 50, 12, 14, 19] };
  }

  /**
   * ประวัติการกดบันทึก ทุกแถวในชีต (แถวที่ถูกแก้ทับ / ลบแล้วยังอยู่) เรียงตามเวลานับ
   * entries = แถวทั้งหมดของรอบ  o = {loc: เฉพาะโลนี้, used: แถวที่ใช้คิดจริง (ตัดผลวันแรกของโลที่ขยับแล้ว) ไม่ส่ง = ทุกแถวที่ยังมีผล}
   * → [{uid, ms, pass, team, kind, who, loc, sku, long, lot, po, qty, act, state, from, by}]
   *   act   = นับ · แก้ (แถวนับที่แทนกองเดิม) · ลบ (ยกเลิกกอง) · ว่าง · ยกเลิกว่าง
   *   state = ใช้อยู่ · ถูกแก้ · ถูกลบ · ไม่ใช้ (โลขยับ นับใหม่วันที่ 2) · '' (แถวลบ / ยกเลิกว่าง)
   *   from  = กองเดิมที่แถวนี้แก้ / ลบ  by = แถวที่มาแก้ / ลบแถวนี้ {who, ms, act}
   */
  function history(entries, o) {
    o = o || {};
    var all = entries || [], want = o.loc ? up(o.loc) : '';
    var byId = {}, next = {};
    all.forEach(function (e) { if (e && e.uid) byId[e.uid] = e; });
    all.forEach(function (e) { if (e && e.ref && byId[e.ref]) next[e.ref] = e; });
    var used = null, kept = {};
    if (o.used) { used = {}; o.used.forEach(function (e) { if (e && e.uid) used[e.uid] = 1; }); }
    (o.kept || []).forEach(function (l) { kept[up(l)] = 1; });
    var out = all.filter(function (e) { return e && e.uid && (!want || up(e.loc) === want); }).map(function (e) {
      var ref = e.ref ? byId[e.ref] : null, nx = next[e.uid];
      var act = e.type === 'ยกเลิก' ? (ref && ref.type === 'ว่าง' ? 'ยกเลิกว่าง' : 'ลบ') : e.type === 'นับ' && ref ? 'แก้' : e.type;
      var state = e.type === 'ยกเลิก' ? '' : nx ? (nx.type === 'ยกเลิก' ? 'ถูกลบ' : 'ถูกแก้') : used && !used[e.uid] ? (kept[up(e.loc)] ? 'ไม่ใช้ (หัวหน้าเลือกใช้ผลวันแรก)' : 'ไม่ใช้ (โลขยับ นับใหม่วันที่ 2)') : 'ใช้อยู่';
      var src = act === 'ลบ' && ref ? ref : e;
      return {
        uid: e.uid, row: e.row || 0, ms: countedAt(e), pass: e.pass || 1, team: e.team || '', kind: e.kind || '', who: e.who || '', loc: up(e.loc),
        sku: src.sku || '', long: src.long || '', lot: String(src.lot == null ? '' : src.lot), po: String(src.po == null ? '' : src.po),
        qty: act === 'ลบ' || act === 'ยกเลิกว่าง' ? '' : e.qty, act: act, state: state,
        from: ref ? { sku: ref.sku || '', long: ref.long || '', lot: String(ref.lot == null ? '' : ref.lot), po: String(ref.po == null ? '' : ref.po), qty: ref.qty } : null,
        by: nx ? { who: nx.who || '', ms: countedAt(nx), act: nx.type === 'ยกเลิก' ? 'ลบ' : 'แก้' } : null,
      };
    });
    return out.sort(function (a, b) { return a.ms - b.ms || a.row - b.row || locCmp(a.loc, b.loc); });
  }

  /** ข้อความสั้นของแถวประวัติ (หน้าหัวหน้า / Excel): นับ 10 · แก้ 10 → 12 (LOT 8 → 9) · ลบกอง 10 · ว่าง */
  function historyText(h) {
    var f = h.from, ch = [];
    if (h.act === 'แก้' && f) {
      if (norm(f.long || f.sku) !== norm(h.long || h.sku)) ch.push('SKU ' + (f.sku || f.long) + ' → ' + (h.sku || h.long));
      if (norm(f.lot) !== norm(h.lot)) ch.push('LOT ' + (f.lot || '-') + ' → ' + (h.lot || '-'));
      if (poKey(f.po) !== poKey(h.po)) ch.push('PO ' + (f.po || '-') + ' → ' + (h.po || '-'));
      return 'แก้ ' + f3(f.qty) + ' → ' + f3(h.qty) + (ch.length ? ' (' + ch.join(', ') + ')' : '');
    }
    if (h.act === 'ลบ') return 'ลบกอง' + (f ? ' ' + f3(f.qty) : '');
    if (h.act === 'นับ') return 'นับ ' + f3(h.qty);
    return h.act;
  }

  /**
   * Excel ผลนับทั้งหมด: ทุกแถวที่กดบันทึก ใครนับ เมื่อไร ทำอะไร ตอนนี้ยังใช้อยู่ไหม (ไม่ใช่แค่ยอดล่าสุด)
   * o = {skus: [[SKU, SKU เต็ม, ชื่อ]], teamName: {id: ชื่อ}, used, round: {id, name}}
   * @returns {{name, aoa, cols}}
   */
  function historySheet(entries, o) {
    o = o || {};
    var names = {}, T = o.teamName || {};
    (o.skus || []).forEach(function (s) { if (s[1]) names[norm(s[1])] = s[2] || ''; if (s[0]) names[norm(s[0])] = names[norm(s[0])] || s[2] || ''; });
    var aoa = [['วันที่', 'เวลา', 'รอบนับ', 'ทีม', 'ประเภท', 'คนนับ', 'Location', 'SKU', 'SKU เต็ม', 'ชื่อสินค้า', 'LOT', 'PO', 'จำนวน',
      'ทำอะไร', 'รายละเอียด', 'สถานะตอนนี้', 'แก้ / ลบโดย', 'แก้ / ลบเมื่อ']];
    history(entries, { used: o.used, kept: o.kept }).forEach(function (h) {
      var tt = thaiTime(h.ms), bt = h.by ? thaiTime(h.by.ms) : null;
      aoa.push([tt.d, tt.t, h.pass, T[h.team] || h.team, h.kind, h.who, h.loc, h.sku, h.long, names[norm(h.long)] || names[norm(h.sku)] || '',
        h.lot, h.po, h.qty === '' || h.qty === null || h.qty === undefined ? '' : +h.qty, h.act, historyText(h), h.state,
        h.by ? h.by.who : '', bt ? bt.d + ' ' + bt.t : '']);
    });
    return { name: 'ผลนับทั้งหมด', aoa: aoa, cols: [11, 9, 7, 12, 10, 14, 12, 14, 18, 30, 7, 14, 8, 10, 28, 18, 14, 19] };
  }

  /** แถวของ Location หนึ่งของทีมหนึ่ง ที่ยังมีผลอยู่ */
  function atLoc(entries, loc, team, pass) {
    var u = up(loc);
    return effective(entries).filter(function (e) { return up(e.loc) === u && (!team || e.team === team) && (!pass || e.pass === pass); });
  }

  var seq = 0;
  /** รหัสแถวที่ไม่ซ้ำข้ามเครื่อง: เครื่อง + เวลา + ลำดับในเครื่อง สคริปต์ใช้กันส่งซ้ำ */
  function uid(device, now) {
    seq = (seq + 1) % 1296;
    return String(device || 'x') + '-' + (now || Date.now()).toString(36) + '-' + seq.toString(36);
  }

  /** รหัสเครื่องสั้น ๆ ตั้งครั้งเดียวต่อเบราว์เซอร์ (หน้าเว็บเก็บไว้เอง) */
  function deviceId(rand) {
    var r = rand || Math.random;
    var s = '';
    for (var i = 0; i < 6; i++) s += 'abcdefghjkmnpqrstuvwxyz23456789'.charAt(Math.floor(r() * 31));
    return s;
  }

  /**
   * ชุดที่จะส่งรอบนี้ ไม่เกิน max แถว เรียงตามที่กรอก
   * แถวยกเลิก / แก้ ต้องไปหลังแถวที่มันชี้เสมอ จึงตัดตามลำดับเดิมเท่านั้น ไม่เลือกข้าม
   */
  function batch(outbox, max) { return (outbox || []).slice(0, max || 40); }

  /**
   * เอาแถวที่ส่งแล้วออกจากคิว แถวที่สคริปต์ไม่รับย้ายไปกองแยก (ไม่หาย ให้คนเห็นและแก้เอง)
   * @returns {{outbox: Array, rejected: Array}}
   */
  function ack(outbox, sent, res) {
    var gone = {}, bad = {};
    (sent || []).forEach(function (e) { gone[e.uid] = 1; });
    ((res && res.rejected) || []).forEach(function (r) { bad[r.uid] = r.why; });
    var rejected = (sent || []).filter(function (e) { return bad[e.uid] !== undefined; })
      .map(function (e) { var c = {}; for (var k in e) c[k] = e[k]; c.why = bad[e.uid]; return c; });
    return { outbox: (outbox || []).filter(function (e) { return !gone[e.uid]; }), rejected: rejected };
  }

  /** รวมแถวจากสคริปต์เข้ากับที่มีอยู่ ตัดซ้ำด้วยรหัสแถว */
  function merge(have, rows) {
    var seen = {}, out = [];
    (have || []).concat(rows || []).forEach(function (e) {
      if (!e || !e.uid || seen[e.uid]) return;
      seen[e.uid] = 1;
      out.push(e);
    });
    return out;
  }

  /* ── ทีมและความคืบหน้า ───────────────────────────────────────────────── */

  /** ทีมของรอบนับ pass แยก Inventory กับ Audit */
  function teamsOf(teams, pass) {
    return (teams || []).filter(function (t) { return (t.pass || 1) === (pass || 1); });
  }

  /**
   * Location ของทีม เรียงตามทางเดิน locList = [[loc, group]] หรือ [{loc, group}]
   * รอบ 1 ทีมได้เป็นแถว (R1, A-01) รอบ 2 ได้เป็นรายโล (R1-03-02) เทียบได้ทั้งสองแบบ
   */
  function teamLocs(team, locList) {
    var zones = {};
    ((team && team.zones) || []).forEach(function (z) { zones[up(z)] = 1; });
    /* เรียงทีละแถว แล้วตามทางเดิน: ทีมที่ได้ทั้ง R1 กับ R1 บน เดินนับชั้นล่างจบก่อน แล้วค่อยขึ้นรถยกนับชั้นบน */
    return (locList || []).map(function (l) { return Array.isArray(l) ? { loc: l[0], group: l[1] } : l; })
      .filter(function (l) { return zones[up(l.group)] || zones[up(l.loc)]; })
      .sort(function (a, b) { return (a.group && b.group ? groupCmp(a.group, b.group) : 0) || locCmp(a.loc, b.loc); });
  }

  /**
   * บัญชีเดินคู่ทีม Inventory: บัญชีที่ได้แถวเหมือนทีม Inventory ทีมหนึ่งทุกแถว เดินไปด้วยกัน จดยอดแยกกัน
   * ไม่ได้เก็บแยกในชีต ดูจากแถวที่ได้ (สคริปต์ไม่ต้องเปลี่ยน) · แถวไม่ตรงกันทุกแถว = บัญชีสุ่มเอง ไม่อยู่ในผล
   * คืน {รหัสทีมบัญชี: ทีม Inventory ที่เดินคู่}
   */
  function pairOf(teams, pass) {
    var list = teamsOf(teams, pass);
    var key = function (t) { return (t.zones || []).map(up).sort().join('|'); };
    var inv = {}, out = {};
    list.forEach(function (t) { if (t.kind !== 'Audit' && (t.zones || []).length && !inv[key(t)]) inv[key(t)] = t; });
    list.forEach(function (t) { if (t.kind === 'Audit' && (t.zones || []).length && inv[key(t)]) out[t.id] = inv[key(t)]; });
    return out;
  }

  /**
   * โลที่พิมพ์ในช่อง "เพิ่มโล" (ของวางผิดที่ / โลที่ไม่มีในรายการ) อยู่ตรงไหนของรอบนับ
   *   mine  = อยู่ในรายการของทีมนี้อยู่แล้ว
   *   other = มีในคลัง แต่อยู่ในรายการทีมอื่น (team = ชื่อทีม) หรือยังไม่มีทีมไหนได้ (team = '')
   *   new   = ไม่มีในรายการโลของคลัง แต่ชื่อเป็นรูปแบบโลจริง (โลใหม่ / ตั้งของชั่วคราว)
   *   odd   = ชื่อไม่เหมือนโลในคลังเลย น่าจะพิมพ์ผิด
   * sug = โลในคลังที่ขึ้นต้นด้วยที่พิมพ์ ไม่เกิน limit · พิมพ์ไม่ถึง 2 ตัว kind = ''
   */
  function locCheck(q, locList, teams, teamId, pass, limit) {
    var u = up(q);
    var res = { loc: u, kind: '', team: '', sug: [] };
    if (u.length < 2) return res;
    var list = (locList || []).map(function (l) { return Array.isArray(l) ? { loc: l[0], group: l[1] } : l; });
    res.sug = list.filter(function (l) { var x = up(l.loc); return x !== u && x.indexOf(u) === 0; })
      .sort(function (a, b) { return locCmp(a.loc, b.loc); })
      .slice(0, limit || 6).map(function (l) { return l.loc; });
    var hit = null;
    for (var i = 0; i < list.length; i++) if (up(list[i].loc) === u) { hit = list[i]; break; }
    if (!hit) { res.kind = isRealLoc(u) ? 'new' : 'odd'; return res; }
    res.loc = hit.loc;
    var p = pass || 1;
    var has = function (t) {
      return (t.pass || 1) === p && (t.zones || []).some(function (z) { return up(z) === up(hit.group) || up(z) === u; });
    };
    var all = (teams || []).filter(has);
    if (all.some(function (t) { return t.id === teamId; })) { res.kind = 'mine'; return res; }
    var own = all.filter(function (t) { return t.kind !== 'Audit'; })[0] || all[0];
    res.kind = 'other';
    res.team = own ? (own.name || own.id) : '';
    return res;
  }

  /** ค่าที่กล้องอ่านได้ → ใส่ช่อง SKU · ตรงกับ SKU / SKU เต็มในคลัง hit = แถวนั้น · ตัดช่องว่างและตัวคั่นที่มองไม่เห็นทิ้ง */
  function scanSku(raw, skus) {
    var code = String(raw == null ? '' : raw).replace(/[\u0000-\u001f\u007f]/g, '').trim();
    var hit = skuExact(skus, code);
    return { code: code, hit: hit, sku: hit ? (hit[0] || hit[1]) : code };
  }

  /**
   * ความคืบหน้าของรอบนับ ให้หน้าหัวหน้า
   *   นับแล้ว (Inventory) = มีแถวนับหรือว่างที่ยังมีผลจากทีม Inventory ทีมไหนก็ได้ในรอบนับนี้
   *   Audit สุ่มแล้ว = มีแถวจาก Audit คนไหนก็ได้ที่โลนั้น
   * locList = [{loc, group, zone}] teams = ทีมของรอบนับนี้ entries = แถวทั้งหมด (ยังไม่ตัดแถวที่ถูกแทน)
   */
  function progress(locList, teams, entries, opts) {
    var o = opts || {};
    var pass = o.pass || 1;
    var min = o.auditMin == null ? AUDIT_MIN : o.auditMin;
    var eff = effective(entries).filter(function (e) { return (e.pass || 1) === pass; });
    var inv = {}, aud = {}, whoInv = {};
    eff.forEach(function (e) {
      var u = up(e.loc);
      if (e.kind === 'Audit') aud[u] = 1;
      else { inv[u] = 1; (whoInv[u] = whoInv[u] || {})[e.who || '?'] = 1; }
    });
    var invTeam = {}, audTeam = {};
    teamsOf(teams, pass).forEach(function (t) {
      (t.zones || []).forEach(function (z) {
        if (t.kind === 'Audit') (audTeam[up(z)] = audTeam[up(z)] || []).push(t.id);
        else invTeam[up(z)] = t.id;
      });
    });
    var known = {};
    var gl = groups(locList).map(function (g) {
      var left = [], invDone = 0, audDone = 0;
      g.locs.forEach(function (l) {
        known[l] = 1;
        if (inv[l]) invDone++; else left.push(l);
        if (aud[l]) audDone++;
      });
      var a = audTeam[up(g.group)] || [];
      var pct = g.n ? Math.round(audDone * 100 / g.n) : 0;
      return {
        group: g.group, zone: g.zone, n: g.n, team: invTeam[up(g.group)] || '', audit: a,
        done: invDone, left: left, auditDone: audDone, auditPct: pct,
        auditLow: a.length > 0 && min > 0 && pct < min,
      };
    });
    var total = gl.reduce(function (s, g) { return s + g.n; }, 0);
    var done = gl.reduce(function (s, g) { return s + g.done; }, 0);
    var teamOut = teamsOf(teams, pass).map(function (t) {
      var mine = gl.filter(function (g) { return t.kind === 'Audit' ? g.audit.indexOf(t.id) !== -1 : g.team === t.id; });
      var n = mine.reduce(function (s, g) { return s + g.n; }, 0);
      var d = mine.reduce(function (s, g) { return s + (t.kind === 'Audit' ? g.auditDone : g.done); }, 0);
      return { id: t.id, name: t.name, kind: t.kind, n: n, done: d, pct: n ? Math.round(d * 100 / n) : 0 };
    });
    var audGroups = gl.filter(function (g) { return g.audit.length; });
    var audN = audGroups.reduce(function (s, g) { return s + g.n; }, 0);
    var audD = audGroups.reduce(function (s, g) { return s + g.auditDone; }, 0);
    /* โลที่คนนับเพิ่มเองนอกรายการ หัวหน้าต้องรู้ว่ามีของอยู่ที่ที่ไม่ได้วางแผนไว้ */
    var extra = {};
    eff.forEach(function (e) { var u = up(e.loc); if (!known[u]) extra[u] = (extra[u] || 0) + 1; });
    return {
      total: total, done: done, pct: total ? Math.round(done * 100 / total) : 0,
      groups: gl, teams: teamOut,
      audit: { n: audN, done: audD, pct: audN ? Math.round(audD * 100 / audN) : 0, min: min },
      extra: Object.keys(extra).sort(locCmp).map(function (l) { return { loc: l, n: extra[l] }; }),
      unassigned: gl.filter(function (g) { return !g.team; }).reduce(function (s, g) { return s + g.n; }, 0),
      people: whoInv,
    };
  }

  /* ── ค้นหาให้ช่องพิมพ์ ───────────────────────────────────────────────── */

  /**
   * SKU ที่ตรงกับที่พิมพ์ จาก SKU ทั้งคลัง (ไม่บอกว่าโลนี้ควรมีอะไร)
   * ขึ้นต้นตรงมาก่อน แล้วมีอยู่ในรหัส แล้วมีในชื่อ skus = [[SKU, SKU เต็ม, ชื่อ]]
   */
  function skuSearch(skus, q, limit) {
    var n = norm(q);
    if (!n) return [];
    var hits = [];
    (skus || []).forEach(function (s) {
      var a = norm(s[0]), b = norm(s[1]), nm = up(s[2]);
      var rank = a.indexOf(n) === 0 || b.indexOf(n) === 0 ? 0
        : a.indexOf(n) !== -1 || b.indexOf(n) !== -1 ? 1
        : nm.indexOf(n) !== -1 ? 2 : -1;
      if (rank !== -1) hits.push({ s: s, rank: rank });
    });
    hits.sort(function (x, y) { return x.rank - y.rank || natCmp(x.s[0] || x.s[1], y.s[0] || y.s[1]); });
    return hits.slice(0, limit || 8).map(function (h) { return h.s; });
  }

  /**
   * ช่องกรอกมีของที่ยังไม่ได้บันทึกไหม (กด "เสร็จ" หรือ "‹ โล" จะได้บันทึกให้ก่อน ไม่ทิ้ง)
   * pile = กองที่กำลังแก้ ถ้าเป็นกองใหม่ให้ส่ง null
   */
  function formDirty(form, pile) {
    var f = form || {};
    var s = function (v) { return String(v == null ? '' : v).trim(); };
    var q = s(f.qty).replace(/,/g, '');
    if (!pile) return !!(s(f.sku) || s(f.lot) || s(f.po) || q);
    var k = norm(f.sku);
    return (k !== norm(pile.sku) && k !== norm(pile.long)) || norm(f.lot) !== norm(pile.lot) ||
      norm(f.po) !== norm(pile.po) || qtyOf(q) !== Number(pile.qty);
  }

  /**
   * กองที่กำลังจะเพิ่มตรงกับกองที่มีในโลแล้วไหม (SKU + LOT + PO เดียวกัน · PO เทียบเลขหลัก) ผู้ใช้สั่ง 2026-12-03
   * สองคนนับกองเดียวกันแล้วกดเพิ่มทั้งคู่ ยอดจะเกินสองเท่า มือถือจึงถามก่อน บอกว่าใครนับไว้เท่าไร เมื่อไร
   * rows = แถวของทีมในโลนี้ (atLoc) v = กองที่พิมพ์ {sku, long, lot, po, qty} me = ชื่อคนนับเครื่องนี้
   * @returns null | {piles: [{uid, who, mine, at, qty}] เก่า → ใหม่, last: กองล่าสุด, qty: ยอดรวมกองเดิม, same: พิมพ์เท่ากองล่าสุด}
   */
  function dupPile(rows, v, me) {
    var lot = norm(v.lot), po = poKey(v.po), m = up(me);
    /* มี SKU เต็มทั้งสองฝั่งเทียบ SKU เต็ม ไม่งั้นเทียบรหัสสั้น (SKU ที่ไม่มีในคลังไม่มี SKU เต็ม) */
    var sameSku = function (r) {
      return r.long && v.long ? norm(r.long) === norm(v.long) : norm(r.sku || r.long) === norm(v.sku || v.long);
    };
    var hit = (rows || []).filter(function (r) {
      return r.type === 'นับ' && sameSku(r) && norm(r.lot) === lot && poKey(r.po) === po;
    }).map(function (r) {
      return { uid: r.uid, who: r.who || '', mine: !!m && up(r.who) === m, at: countedAt(r), qty: Number(r.qty) || 0 };
    }).sort(function (a, b) { return a.at - b.at; });
    if (!hit.length) return null;
    var last = hit[hit.length - 1];
    var sum = round3(hit.reduce(function (s, h) { return s + h.qty; }, 0));
    return { piles: hit, last: last, qty: sum, same: Number(v.qty) === last.qty };
  }

  /**
   * จำนวนที่พิมพ์ คูณและบวกได้ เช่น "4×6×3" = 72 (แถว × ชั้น), "4×6×3+5" = 77 (บวกเศษ) คูณก่อนบวก
   * รับ x X * แทน × ได้ ตัดจุลภาค · ผิดรูป (ว่าง, เครื่องหมายไม่มีตัวเลขข้าง ๆ, ตัวอักษรอื่น) คืน NaN
   */
  function qtyOf(v) {
    var t = String(v == null ? '' : v).replace(/[,\s]/g, '');
    if (!t) return NaN;
    var terms = t.split('+'), sum = 0;
    for (var i = 0; i < terms.length; i++) {
      var parts = terms[i].split(/[×xX*]/), prod = 1;
      for (var j = 0; j < parts.length; j++) {
        if (!/^(\d+\.?\d*|\.\d+)$/.test(parts[j])) return NaN;
        prod *= Number(parts[j]);
      }
      sum += prod;
    }
    return round3(sum);
  }

  /**
   * รายการ PO ของรอบ รวม PO ที่ต่างกันแค่เลขต่อท้าย (-01 -26) เป็นแถวเดียวด้วยเลขหลัก
   * [[PO, Supplier, [SKU เต็ม], [LOT], วันรับแรก]] → แบบเดียวกัน SKU / LOT รวมกัน วันรับเอาวันแรกสุด
   * รอบเก่าที่ไม่มีช่อง SKU / LOT ยังไม่มีเหมือนเดิม · เรียกกับผลที่รวมแล้วได้ ผลเหมือนเดิม (หน้ากรอกเรียกบ่อย จำผลล่าสุดไว้)
   */
  var poMemo = { src: null, out: [] };
  function poMerge(pos) {
    var list = pos || [];
    if (poMemo.src === list) return poMemo.out;
    var by = {}, out = [];
    var uniq = function (a, b) {
      var seen = {}, r = [];
      a.concat(b).forEach(function (x) { var k = norm(x); if (k && !seen[k]) { seen[k] = 1; r.push(x); } });
      return r.sort(natCmp);
    };
    list.forEach(function (p) {
      if (!p) return;
      var key = poKey(p[0]);
      if (!key) return;
      var m = by[key];
      if (!m) {
        m = by[key] = [poBase(p[0]), p[1] || '', Array.isArray(p[2]) ? p[2].slice() : null, Array.isArray(p[3]) ? p[3].slice() : null, p[4] || ''];
        out.push(m);
        return;
      }
      if (!m[1] && p[1]) m[1] = p[1];
      if (Array.isArray(p[2])) m[2] = uniq(m[2] || [], p[2]);
      if (Array.isArray(p[3])) m[3] = uniq(m[3] || [], p[3]);
      var d = p[4] || '', iso = /^\d{4}-\d{2}-\d{2}$/;
      if (d && (!m[4] || (iso.test(d) && (!iso.test(m[4]) || d < m[4])))) m[4] = d;
    });
    out.forEach(function (m) { if (!m[2]) m.length = 2; else if (!m[3]) m[3] = []; });
    poMemo = { src: list, out: out };
    return out;
  }

  /** PO ที่พิมพ์ (มีหรือไม่มีเลขต่อท้ายก็ได้) ในรายการ PO ของรอบ → แถวที่รวมแล้ว หรือ null · 0 / ว่าง = null */
  function poFind(pos, po) {
    var n = poKey(po);
    if (!n || n === '0') return null;
    var list = poMerge(pos);
    for (var i = 0; i < list.length; i++) if (poKey(list[i][0]) === n) return list[i];
    return null;
  }

  /** PO ที่เคยรับ SKU นี้ตามยอดตั้งต้น (pos แบบเก่าที่ไม่มีรายการ SKU = ไม่มี) */
  function posOfSku(pos, skus, sku) {
    var ex = skuExact(skus, sku);
    var key = (ex ? [norm(ex[0]), norm(ex[1])] : [norm(sku)]).filter(function (k) { return k; });
    if (!key.length) return [];
    return poMerge(pos).filter(function (p) {
      return Array.isArray(p[2]) && p[2].some(function (h) { return key.indexOf(norm(h)) !== -1; });
    });
  }

  var newest = function (a, b) { return String(b).localeCompare(String(a), 'en', { numeric: true }); };

  /**
   * ปุ่มเลือก PO บนแป้นตัวเลข: PO ที่เคยรับ SKU นี้ ใหม่สุดก่อน → [[PO, Supplier]]
   * PO ละปุ่มเดียวเป็นเลขหลัก (-01 -26 ที่ทยอยรับรวมกันแล้ว)
   * ใส่ LOT แล้วเหลือเฉพาะ PO ที่มี LOT นั้น (ถ้าไม่มีสักใบ ขึ้นทั้งหมด ให้คำเตือนเป็นตัวบอก)
   */
  function poChoices(pos, skus, sku, lot) {
    var list = posOfSku(pos, skus, sku), l = norm(lot);
    if (l && l !== '0') {
      var hit = list.filter(function (p) { return (p[3] || []).some(function (x) { return norm(x) === l; }); });
      if (hit.length) list = hit;
    }
    return list.map(function (p) { return [String(p[0]), p[1] || '']; }).sort(function (a, b) { return newest(a[0], b[0]); });
  }

  /** ปุ่มเลือก LOT: ใส่ PO ที่มีในสมุดแล้ว = LOT ของ PO นั้น · ยังไม่ใส่ = LOT ทุกใบที่เคยรับ SKU นี้ ใหม่สุดก่อน */
  function lotChoices(pos, skus, sku, po) {
    var hit = poFind(pos, po), rows = hit && Array.isArray(hit[3]) ? [hit] : [];
    if (!rows.length) rows = posOfSku(pos, skus, sku);
    var seen = {}, out = [];
    rows.forEach(function (p) {
      (p[3] || []).forEach(function (l) { var k = norm(l); if (k && k !== '0' && !seen[k]) { seen[k] = 1; out.push(String(l)); } });
    });
    return out.sort(newest);
  }

  /**
   * กองที่กรอกเข้ากับสมุดไหม (ไม่มียอด คนนับยังนับแบบไม่รู้ยอด)
   * v = {sku, long, lot, po}  pos = [[PO, Supplier, [SKU เต็มที่เคยรับ], [LOT ที่เคยรับ]]]  skus = [[SKU, SKU เต็ม, ชื่อ]]
   * typing = เช็คระหว่างพิมพ์ ไม่เตือนเรื่องช่องว่าง (ยังพิมพ์ไม่เสร็จ)
   * LOT / PO = 0 คือไม่มีป้าย ไม่เช็คต่อ · รอบที่ดึงยอดก่อนมีข้อมูลนี้ (ไม่มีสองช่องหลัง) เช็คแค่ว่ามี PO นี้
   * @returns {string[]} คำเตือน ว่าง = ผ่าน
   */
  function pileWarn(v, pos, skus, typing) {
    var x = v || {}, out = [];
    var s = function (a) { return String(a == null ? '' : a).trim(); };
    var lot = s(x.lot), po = s(x.po);
    if (!typing) {
      if (!lot && !po) out.push('ไม่ได้ใส่ LOT และ PO (ไม่มีป้าย ให้ใส่ 0)');
      else if (!lot) out.push('ไม่ได้ใส่ LOT (ไม่มีป้าย ให้ใส่ 0)');
      else if (!po) out.push('ไม่ได้ใส่ PO (ไม่มีป้าย ให้ใส่ 0)');
    }
    if (!po || norm(po) === '0' || !(pos || []).length) return out;
    var hit = poFind(pos, po);   // พิมพ์แค่เลขหลัก หรือมี -01 ต่อท้าย ก็เป็น PO เดียวกัน
    if (!hit) { if (!typing || po.length >= 4) out.push('ไม่พบ PO ' + po + ' ในสมุด'); return out; }
    var have = hit[2] || [], lots = hit[3] || [];
    var short = {};
    (skus || []).forEach(function (k) { if (k[1]) short[norm(k[1])] = k[0] || k[1]; });
    var key = [norm(x.long), norm(x.sku)].filter(function (k) { return k; });
    if (have.length && key.length && !have.some(function (h) { var a = norm(h); return key.indexOf(a) !== -1 || key.indexOf(norm(short[a])) !== -1; })) {
      var names = have.map(function (h) { return short[norm(h)] || h; });
      out.push('PO ' + hit[0] + ' ไม่เคยรับ ' + (x.sku || x.long) +
        (names.length <= 4 ? ' (เคยรับ ' + names.join(', ') + ')' : ' (เคยรับ ' + names.length + ' SKU อื่น)'));
    }
    if (lots.length && lot && norm(lot) !== '0' && !lots.some(function (l) { return norm(l) === norm(lot); })) {
      out.push('LOT ' + lot + ' ไม่ตรงกับ PO ' + hit[0] + ' (PO นี้มี LOT ' + lots.slice(0, 4).join(', ') + (lots.length > 4 ? ' …' : '') + ')');
    }
    return out;
  }

  /* รุ่นสคริปต์ที่หน้าเว็บนี้ต้องใช้ (ต้องตรงกับ VERSION ใน apps-script/stocktake-api.gs) */
  var API_V = 7;
  /** คำตอบจากสคริปต์รุ่นเก่ากว่าที่หน้าเว็บต้องใช้ไหม (ลืม Deploy เวอร์ชันใหม่) → {have, need} หรือ null */
  function oldScript(res) {
    if (!res || typeof res !== 'object') return null;
    var have = +res.v || 0;
    return have >= API_V ? null : { have: have, need: API_V };
  }

  /** SKU ที่พิมพ์ตรงตัวกับในรายการไหม (ตรง SKU หรือ SKU เต็ม) */
  function skuExact(skus, q) {
    var n = norm(q);
    if (!n) return null;
    for (var i = 0; i < (skus || []).length; i++) {
      if (norm(skus[i][0]) === n || norm(skus[i][1]) === n) return skus[i];
    }
    return null;
  }

  /** PO ที่ขึ้นต้นด้วยที่พิมพ์ พร้อมชื่อ Supplier pos = [[PO, Supplier]] · เลขหลัก (-01 -26 รวมแล้ว) พิมพ์เลขต่อท้ายมาด้วยก็หาเจอ */
  function poSearch(pos, q, limit) {
    var n = norm(q).replace(/^(\d{6,})-\d{0,2}$/, '$1');
    if (n.length < 2) return [];
    return poMerge(pos).filter(function (p) { return norm(p[0]).indexOf(n) === 0; }).slice(0, limit || 6);
  }

  /* ── สมุดขยับระหว่างนับ ──────────────────────────────────────────────── */

  /**
   * แถวในสมุดที่ลงหลังดึงยอดตั้งต้น (เลขแถวเกิน lastRow) จากคำตอบ tx-fifo
   * หยุดรับ-จ่ายระหว่างนับ จึงไม่ควรมีเลย ถ้ามีแปลว่ายอดตั้งต้นอาจไม่ใช่ตัวเทียบที่ถูกแล้ว
   *   ก่อนตัดยอด = ของที่ขาย / รับก่อนตัดยอดแต่เพิ่งลง → ดึงยอดตั้งต้นใหม่
   *   ระหว่างนับ = มีของเข้า-ออกจริงระหว่างนับ → โลนั้นต้องนับใหม่หรือหักตาม
   * cutoff = 'yyyy-mm-dd HH:mm' วันที่ของแถวมีแค่วัน แถวที่ลงวันเดียวกับวันตัดยอดบอกว่าไม่แน่ใจ
   */
  function movesAfter(fifo, lastRow, cutoff) {
    var f = fifo || {};
    var day = String(cutoff || '').slice(0, 10);
    var out = [];
    (f.rows || []).forEach(function (r) {
      if (!(r[0] > lastRow)) return;
      var date = r[8] >= 0 && (r[9] & 8) ? (f.days || [])[r[8]] : '';
      var when = !date ? 'ไม่มีวันที่' : !day ? '' : date < day ? 'ก่อนตัดยอด' : date > day ? 'ระหว่างนับ' : 'วันตัดยอด';
      var sk = (f.skus || [])[r[1]] || [];
      out.push({
        row: r[0], date: date, when: when, sku: sk[0] || sk[1] || '', name: sk[2] || '',
        type: r[7] === 2 ? 'ขาย' : r[7] === 1 ? 'เบิก' : 'รับ/ย้าย',
        qty: r[6], from: r[4] >= 0 ? (f.locs || [])[r[4]] : '', to: r[5] >= 0 ? (f.locs || [])[r[5]] : '',
      });
    });
    return out;
  }

  /* ── ลิงก์ ─────────────────────────────────────────────────────────────── */

  /**
   * ลิงก์หน้ากรอกที่หัวหน้าส่งให้คนนับ URL สคริปต์กับรหัสอยู่หลัง # ไม่ถูกส่งไปที่ GitHub
   * หน้ากรอกเก็บไว้ในเครื่องแล้วลบออกจากช่องที่อยู่ทันที
   */
  /* ── นับ 2 วัน ────────────────────────────────────────────────────────── */

  /**
   * รอบที่แบ่งนับ 2 วัน
   *   วันแรก   = โลที่ไม่มีของขายออกระหว่างนับ (R กับโลปิดของ C/D) Outbound ยังส่งของจากโลเปิดได้
   *   วันที่ 2 = โลที่ยังขายอยู่ในวันแรก (S, A, B ทั้งโซน กับโลเปิดในโซนอื่น) นับตอนสต๊อกนิ่งแล้ว
   * ตัดยอดเช้าวันที่ 2 ครั้งเดียว ผลนับวันแรกเทียบกับยอดนั้นได้ ถ้าโลนั้นไม่มีรายการในสมุดหลังเริ่มนับวันแรก
   * โลวันแรกที่ขยับ (moved) นับใหม่วันที่ 2 ผลนับวันแรกของโลนั้นไม่ใช้
   *
   * ค่าตั้งของรอบ settings.day2 = { zones: [โซนที่นับวันที่ 2 ทั้งโซน], locs: [โลเปิดในโซนอื่น], openToo: 1 = เอาโลเปิดด้วย,
   *   row1: แถวสุดท้ายในสมุดตอนเริ่มวันแรก, on: 1 = เปิดนับวันที่ 2 แล้ว, at: เวลาที่เปิด (ms), moved: [โลวันแรกที่ขยับ] }
   * ไม่มี / ว่าง = นับวันเดียว → null
   */
  function day2Of(settings) {
    var d = settings && settings.day2;
    if (!d || typeof d !== 'object') return null;
    var list = function (v) { return (Array.isArray(v) ? v : []).map(up).filter(function (x) { return x; }); };
    var zones = list(d.zones), locs = list(d.locs);
    if (!zones.length && !locs.length && !d.openToo) return null;
    return { zones: zones, locs: locs, openToo: d.openToo ? 1 : 0, row1: +d.row1 || 0, on: d.on ? 1 : 0, at: +d.at || 0, moved: list(d.moved), kept: list(d.kept) };
  }

  /** ตัวเช็คว่าโลนี้นับวันที่ 2 ไหม (อยู่ในโซนที่เลือก หรือเป็นโลเปิดที่ระบุ) ไม่ได้แบ่งวัน = ไม่ใช่ทุกโล */
  function day2Test(day2) {
    if (!day2) return function () { return false; };
    var z = {}, l = {};
    (day2.zones || []).forEach(function (x) { z[up(x)] = 1; });
    (day2.locs || []).forEach(function (x) { l[up(x)] = 1; });
    return function (loc) { var u = up(loc); return !!(u && (l[u] || z[up(parseLoc(u).zone)])); };
  }

  /** ตัวเช็คว่าโลนี้ยังนับไม่ได้ (รอวันที่ 2) เปิดวันที่ 2 แล้ว หรือไม่ได้แบ่งวัน = นับได้ทุกโล */
  function day2Wait(day2) {
    return day2 && !day2.on ? day2Test(day2) : function () { return false; };
  }

  /**
   * แบ่งวันตามกติกา: โซนที่เลือกนับวันที่ 2 ทั้งโซน · openToo = โลที่สมุดบอกว่าเปิดขายอยู่ในโซนอื่นนับวันที่ 2 ด้วย
   * piles = ยอดตั้งต้น [[Location, SKU, SKU เต็ม, ชื่อ, LOT, PO, ยอด, เปิดขาย]] โลว่างตามสมุดไม่มีกอง จึงเป็นวันแรก
   * day1 = โลเปิดที่หัวหน้าย้ายมานับวันแรก (ดู day1Open) ไม่ใส่ = ไม่มี
   * @returns {{zones: string[], locs: string[], openToo: number}}
   */
  function day2Plan(piles, zones, openToo, day1) {
    var z = {}, zl = [], one = {};
    (zones || []).forEach(function (x) { var u = up(x); if (u && !z[u]) { z[u] = 1; zl.push(u); } });
    (day1 || []).forEach(function (x) { one[up(x)] = 1; });
    var locs = openToo ? openLocs(piles).filter(function (u) { return !z[up(parseLoc(u).zone)] && !one[u]; }) : [];
    return { zones: zl, locs: locs.sort(locCmp), openToo: openToo ? 1 : 0 };
  }

  /**
   * โลเปิดที่หัวหน้าย้ายมานับวันแรก (สมุดใส่เปิดไว้ แต่หน้างานไม่ได้ขายจากโลนี้ · ผู้ใช้ขอ 2026-12-19 ระหว่างนับวันแรก)
   * ไม่ได้เก็บแยก: = โลเปิดนอกโซนวันที่ 2 ที่ไม่อยู่ในรายการโลวันที่ 2 ที่บันทึกไว้ · ส่งเป็นอาร์กิวเมนต์ที่ 4 ของ day2Plan ให้คงไว้
   * day2 = ค่าจาก day2Of · ไม่ได้ติ๊กโลเปิด = ว่าง (โลเปิดนับวันแรกทั้งหมดอยู่แล้ว)
   */
  function day1Open(piles, day2) {
    if (!day2 || !day2.openToo) return [];
    var l = {};
    (day2.locs || []).forEach(function (x) { l[up(x)] = 1; });
    return day2Plan(piles, day2.zones, 1).locs.filter(function (u) { return !l[u]; });
  }

  /**
   * โลเปิดขายที่ไปนับวันที่ 2 (สถานะเปิดในยอดตั้งต้น) ไม่ซ้ำ
   * QA / IQA / RIB เป็นที่พักของ ไม่ได้หยิบขายระหว่างนับ นับวันแรกเสมอ แม้มีของใส่ว่าเปิด (ผู้ใช้บอก 2026-11-22, 2026-12-18)
   * ถ้าจะนับวันที่ 2 จริง ๆ เลือกเป็นโซนวันที่ 2 ทั้งโซนได้
   */
  function openLocs(piles) {
    var seen = {}, out = [];
    (piles || []).forEach(function (p) {
      var u = up(p && p[0]);
      if (!p || !p[7] || !u || seen[u] || SPECIAL.indexOf(parseLoc(u).zone) !== -1) return;
      seen[u] = 1;
      out.push(u);
    });
    return out;
  }

  var DAY2_SLACK = 15 * 60000;   // นาฬิกามือถือคลาดจากชีตได้ไม่กี่นาที ใช้เฉพาะแถวที่ต้องเชื่อเวลาบนเครื่อง
  var DAY2_LATE = 10 * 60000;    // เวลาบนเครื่องเร็วกว่าเวลาที่ชีตรับเกินนี้ = นับตอนออฟไลน์แล้วเพิ่งส่ง

  /**
   * เวลานับของแถว → [ms, เทียบตรง ๆ ได้ไหม]
   *   ชีตรับแล้ว และเวลาบนเครื่องใกล้กับเวลาที่ชีตรับ = ใช้เวลาที่ชีตรับ (นาฬิกาเดียวกับเวลาเปิดวันที่ 2 เทียบตรง ๆ ได้)
   *   นับตอนออฟไลน์แล้วเพิ่งส่ง (เวลาบนเครื่องเร็วกว่ามาก) หรือแถวที่ยังไม่ได้ส่ง = ใช้เวลาบนเครื่อง เผื่อนาฬิกาคลาด
   */
  function stampOf(e) {
    var server = e && typeof e.at === 'number' && e.at > 0 ? e.at : 0;
    var client = Date.parse(e && e.clientAt) || (e && typeof e.at === 'string' ? Date.parse(e.at) : 0) || 0;
    if (server && (!client || client >= server - DAY2_LATE)) return [server, true];
    return [client || server, false];
  }

  /** เวลานับของแถว (ms) */
  function countedAt(e) { return stampOf(e)[0]; }

  /**
   * โลวันแรกที่ขยับหลังนับ (moved): ตัดผลนับวันแรกออก ใช้แถวที่นับหลังเปิดวันที่ 2
   * โลที่หัวหน้าเลือกใช้ผลวันแรก (kept, สคริปต์รุ่น 13): กลับกัน ตัดแถวรอบ 1 ที่นับหลังเปิดวันที่ 2 ออก (รอบ 2/3 วันนี้ใช้ตามปกติ)
   * ใช้เส้นเวลาเดียวกัน แถวหนึ่งจึงไม่มีทางถูกนับทั้งสองชุด
   */
  function voidMoved(entries, day2) {
    var list = entries || [];
    if (!day2 || !day2.on || !day2.at || !((day2.moved || []).length + (day2.kept || []).length)) return list;
    var m = {}, k = {};
    (day2.moved || []).forEach(function (l) { m[up(l)] = 1; });
    (day2.kept || []).forEach(function (l) { k[up(l)] = 1; });
    return list.filter(function (e) {
      var u = up(e.loc);
      if (!m[u] && !k[u]) return true;
      var t = stampOf(e), late = t[0] >= day2.at - (t[1] ? 0 : DAY2_SLACK);
      return m[u] ? late : !late || (+e.pass || 1) !== 1;
    });
  }

  /** โลวันแรกที่ขยับ: กองวันแรก กับกองที่นับรอบ 1 หลังเปิดวันที่ 2 (ไว้บอกหัวหน้าก่อนเลือกใช้ผลวันไหน) */
  function day2Split(entries, day2, loc) {
    var u = up(loc), d1 = [], d2 = [];
    if (!day2 || !day2.at) return { day1: 0, today: 0 };
    (entries || []).forEach(function (e) {
      if (!e || up(e.loc) !== u || (+e.pass || 1) !== 1) return;
      var t = stampOf(e);
      (t[0] >= day2.at - (t[1] ? 0 : DAY2_SLACK) ? d2 : d1).push(e);
    });
    var n = function (a) { return effective(a).filter(function (e) { return e.type === 'นับ'; }).length; };
    return { day1: n(d1), today: n(d2) };
  }

  /**
   * โลวันแรกที่มีรายการในสมุดหลังเริ่มนับวันแรก (แถวหลัง row1) → ต้องนับใหม่วันที่ 2
   * วันที่ในสมุดไม่มีเวลา รู้ไม่ได้ว่าขยับก่อนหรือหลังคนนับผ่านโลนั้น จึงให้นับใหม่ทุกโลที่ขยับ
   * fifo = คำตอบ tx-fifo ตอนเช้าวันที่ 2 · locNames = โลในรายการนับ (ไม่รวมแถวที่ตั้งไม่นับ)
   * @returns {Array<{loc, rows: Array}>} เรียงตามทางเดิน · ยังไม่รู้ row1 = [] (เช็คไม่ได้)
   */
  function day2Moved(fifo, day2, locNames) {
    if (!day2 || !day2.row1) return [];
    var is = day2Test(day2), mine = {}, by = {};
    (locNames || []).forEach(function (l) { var u = up(l); if (u && !is(u)) mine[u] = 1; });
    movesAfter(fifo, day2.row1, '').forEach(function (m) {
      [m.from, m.to].forEach(function (l) {
        var u = up(l);
        if (u && mine[u]) (by[u] = by[u] || []).push(m);
      });
    });
    return Object.keys(by).sort(locCmp).map(function (u) { return { loc: u, rows: by[u] }; });
  }

  /* ── ห้องควบคุมการนับ ─────────────────────────────────────────────────── */

  /*
   * ค่าตั้งของห้องควบคุม หน่วยเป็นนาที ยกเว้นที่บอก
   *   win   ความเร็วคิดจากเวลาทำงานล่าสุดนานเท่านี้
   *   gap   ทีมไม่ส่งอะไรเลยนานเกินนี้ = พัก ไม่นับเป็นเวลาทำงาน · ไม่มีใครนับเลยนานเกินนี้ = ทั้งรอบหยุดอยู่
   *   idle  ทีมเงียบนานเกินนี้ขณะที่ทีมอื่นยังนับ = เตือน
   *   here  คนที่นับภายในนี้ถือว่ายังอยู่ที่โลนั้น (จุดบนผัง)
   *   spikeMin / spikeBad / spikePct  แถวที่นับแล้วอย่างน้อย spikeMin โล ต่างกับสมุดอย่างน้อย spikeBad โล และตั้งแต่ spikePct% = ผิดปกติ
   *   slow  ทีมที่จะเสร็จช้ากว่าทีมที่ว่างก่อนเกินนี้ = บอกให้ย้ายคนไปช่วย
   */
  var CTRL = { win: 30, gap: 10, idle: 20, here: 5, spikeMin: 5, spikeBad: 3, spikePct: 40, slow: 45 };
  var MIN_MS = 60000;

  /** ตำแหน่งของโลในผังของแถว: แร็ค = ช่อง × ชั้น · พื้น / ชั้นวาง = ตำแหน่ง × ชั้น (ถ้ามี) · ชื่อพิเศษ (QA) = ช่องเดียว */
  function cellPos(loc) {
    var m = LOC_RE.exec(up(loc));
    if (!m) return { col: 1, row: 1 };
    if (m[1] === 'R' && m[2]) return { col: +m[3], row: +m[4] };
    return { col: +m[4], row: m[5] ? +m[5] : 1 };
  }

  /**
   * ความเร็วตอนทำงานจริง (โล/ชม.) ของทีมหนึ่ง
   *   done = เวลาที่แต่ละโลของทีมถูกนับ (แถวแรกของโลนั้น)   acts = เวลาของทุกแถวที่ทีมส่งมา (ทุกกอง ทุกการแก้)
   * เวลาที่ใช้กับหนึ่งโล = จากแถวแรกของโลนั้นถึงแถวแรกของโลถัดไป หักช่วงที่ทีมไม่ส่งอะไรเลยนานเกิน gap นาที
   * (พัก กินข้าว ข้ามคืน) โลที่นานเพราะกองเยอะยังนับเป็นเวลาทำงาน เพราะมีแถวเข้ามาเรื่อย ๆ
   * ดูย้อนจากโลล่าสุดกลับไปจนได้เวลาทำงานครบ win นาที ตัวเลขจึงเป็นของช่วงล่าสุด และเวลาพักไม่ดึงให้ช้าลง
   * (ทีมที่เพิ่งกลับจากพักแล้วนับได้โลเดียว ยังได้ความเร็วของช่วงก่อนพัก ไม่ใช่หนึ่งโลต่อครึ่งชั่วโมง)
   * ยังมีไม่ถึงสองโล หรือทุกช่วงเป็นช่วงพัก = ยังคิดไม่ได้ คืน 0
   */
  function paceOf(done, acts, win, gap) {
    var num = function (x, y) { return x - y; };
    var T = done.slice().sort(num), A = acts.slice().sort(num);
    var winMs = win * MIN_MS, gapMs = gap * MIN_MS;
    var k = 0, D = 0, j = A.length - 1;
    for (var i = T.length - 1; i >= 1 && D < winMs; i--) {
      var lo = T[i - 1], hi = T[i], work = 0, at = hi;
      while (j >= 0 && A[j] >= hi) j--;
      var p = j;
      for (; p >= 0 && A[p] > lo; p--) {
        if (at - A[p] <= gapMs) work += at - A[p];
        at = A[p];
      }
      if (at - lo <= gapMs) work += at - lo;
      j = p;
      if (work > 0) { k++; D += work; }
    }
    return k ? Math.round(k * 36000000 / D) / 10 : 0;
  }

  /** ระยะเวลาเป็นคำ: ไม่ถึงสองชั่วโมงบอกเป็นนาที นานกว่านั้น (ข้ามคืนระหว่างวันแรกกับวันที่ 2) บอกเป็นชั่วโมง */
  function spanText(min) { return min < 120 ? min + ' นาที' : Math.round(min / 60) + ' ชม.'; }

  /** % ที่ไม่ขึ้น 100 จนกว่าจะครบจริง (เหลือโลเดียวจากพันโลปัดแล้วได้ 100) */
  function pctOf(done, total) {
    if (!total) return 0;
    return done >= total ? 100 : Math.min(99, Math.round(done * 100 / total));
  }

  /**
   * ห้องควบคุมการนับ: ภาพรวมสดของรอบนับ คิดจากบันทึกนับที่มีอยู่แล้ว ไม่ต้องถามสคริปต์เพิ่ม
   *
   * in = {
   *   locs     โลที่นับได้ตอนนี้ [{loc, group, zone}] (ไม่รวมแถวที่ไม่นับ และโลที่รอวันที่ 2)
   *   wait     โลที่รอวันที่ 2 [{loc, group, zone}] ขึ้นในผังเป็นช่องรอ
   *   teams    ทีมทั้งหมดของรอบ   pass = รอบนับ
   *   entries  แถวบันทึกนับ (ตัดผลนับวันแรกของโลที่ขยับแล้ว)
   *   lines    ผลวิเคราะห์ (analyze().lines) ใช้บอกว่าโลที่นับแล้วต่างกับสมุดไหม
   *   again    โลที่ต้องนับใหม่ (ของขยับหลังนับวันแรก)
   *   now      เวลาตอนนี้ (ms)   counting = เปิดรับนับอยู่ไหม (เตือนเรื่องทีมเงียบเฉพาะตอนเปิดนับ)
   *   opts     ค่าตั้งที่ต่างจาก CTRL
   * }
   *
   * โลถือว่านับแล้วเมื่อทีม Inventory ทีมไหนก็ได้มีแถวที่ยังมีผลอยู่ (เหมือน progress) เวลาที่นับ = แถวแรกของโลนั้น
   * ความเร็วคิดจากเวลาที่ทำงานจริงของแต่ละทีม (ดู paceOf) ความเร็วรวม = ผลรวมของทีมที่ยังมีงานเหลือ
   * เวลาคาดว่าเสร็จคิดทีละทีม เพราะแต่ละทีมมีแถวของตัวเอง ทีมที่เสร็จช้าสุดคือเวลาเสร็จของทั้งรอบ
   * ทีมที่ยังไม่มีความเร็วของตัวเอง (ยังไม่เริ่ม) ใช้ความเร็วเฉลี่ยของทีมอื่นไปก่อน (guess)
   *
   * @returns {{now, total, done, left, pct, pace, eta, etaTeam, etaGuess, paused, active, first, last,
   *            acc: {checked, ok, pct}, teams, groups, cells, alerts}}
   *   cells  = {โล: {s: todo|ok|bad|again|wait, at, who: [คนนับ], here: [คนที่อยู่ตรงนี้ตอนนี้], team}}
   *   teams  = [{id, name, total, done, left, pct, pace, eta, guess, last: {loc, who, at}, idle, started, here}]
   *   groups = [{group, zone, locs, total, done, bad, wait, team}]
   *   alerts = [{level: warn|info|ok, code, text, blind?, team?, group?}] blind = บอกผลต่างกับสมุด ห้ามขึ้นจอที่คนนับเห็น
   */
  function control(input) {
    var o = input || {};
    var pass = o.pass || 1;
    var c = {}, key;
    for (key in CTRL) c[key] = o.opts && o.opts[key] != null ? +o.opts[key] : CTRL[key];
    var tidy = function (l) { return { loc: up(l.loc), group: l.group, zone: l.zone }; };
    var locs = (o.locs || []).map(tidy), wait = (o.wait || []).map(tidy);
    var listed = {}, badLoc = {}, again = {};
    locs.forEach(function (l) { listed[l.loc] = 1; });
    (o.lines || []).forEach(function (L) { if (L.group !== G.OK && L.group !== G.LEFT) badLoc[up(L.loc)] = 1; });
    (o.again || []).forEach(function (l) { again[up(l)] = 1; });

    /* นาฬิกาเครื่องหัวหน้าช้ากว่าชีต แถวล่าสุดจะดูเหมือนมาจากอนาคต ใช้เวลาของแถวล่าสุดเป็น "ตอนนี้" แทน */
    var now = o.now || Date.now();
    var mine = (o.entries || []).filter(function (e) { return (e.pass || 1) === pass; });
    mine.forEach(function (e) { var t = countedAt(e); if (t > now) now = t; });

    /* โลไหนนับแล้ว ตอนไหน ใครนับ: แถวที่ยังมีผลของ Inventory */
    var doneAt = {}, whoAt = {};
    effective(mine).forEach(function (e) {
      if (e.kind === 'Audit') return;
      var u = up(e.loc), t = countedAt(e) || 0;
      if (doneAt[u] === undefined) doneAt[u] = t;
      else if (t && (!doneAt[u] || t < doneAt[u])) doneAt[u] = t;
      (whoAt[u] = whoAt[u] || {})[e.who || '?'] = 1;
    });

    /* ใครอยู่ไหนล่าสุด: ทุกแถว รวมแถวที่ถูกแก้หรือยกเลิก (ยังทำงานอยู่ที่โลนั้น) */
    var people = {}, teamLast = {}, teamActs = {}, lastAny = 0, firstAny = 0;
    mine.forEach(function (e) {
      var t = countedAt(e);
      if (!t) return;
      if (!firstAny || t < firstAny) firstAny = t;
      if (t > lastAny) lastAny = t;
      var id = (e.team || '') + '|' + (e.who || '?');
      if (!people[id] || t > people[id].at) people[id] = { who: e.who || '?', team: e.team || '', kind: e.kind || '', loc: up(e.loc), at: t };
      if (e.kind === 'Audit') return;
      (teamActs[e.team] = teamActs[e.team] || []).push(t);
      if (!teamLast[e.team] || t > teamLast[e.team].at) teamLast[e.team] = { loc: up(e.loc), who: e.who || '?', at: t };
    });

    var owner = {};
    var tl = teamsOf(o.teams, pass).filter(function (t) { return t.kind !== 'Audit'; });
    tl.forEach(function (t) { (t.zones || []).forEach(function (z) { owner[up(z)] = t.id; }); });
    var hereMs = c.here * MIN_MS;
    var teams = tl.map(function (t) {
      var list = teamLocs(t, locs), done = 0, times = [];
      list.forEach(function (l) {
        if (doneAt[l.loc] === undefined) return;
        done++;
        if (doneAt[l.loc]) times.push(doneAt[l.loc]);
      });
      var last = teamLast[t.id] || null;
      var here = 0;
      Object.keys(people).forEach(function (id) {
        var p = people[id];
        if (p.team === t.id && p.kind !== 'Audit' && now - p.at <= hereMs) here++;
      });
      return {
        id: t.id, name: t.name || t.id, total: list.length, done: done, left: list.length - done, pct: pctOf(done, list.length),
        pace: paceOf(times, teamActs[t.id] || [], c.win, c.gap), eta: 0, guess: false,
        last: last, idle: last ? Math.floor((now - last.at) / MIN_MS) : null, started: !!last, here: here,
      };
    });

    var paced = teams.filter(function (t) { return t.pace > 0; });
    var avg = paced.length ? paced.reduce(function (sum, t) { return sum + t.pace; }, 0) / paced.length : 0;
    teams.forEach(function (t) {
      var p = t.pace || avg;
      if (!t.left || !p) return;
      t.eta = Math.round(now + t.left / p * 3600000);
      t.guess = !t.pace;
    });
    var open = teams.filter(function (t) { return t.left > 0; });
    var eta = 0, etaTeam = null;
    if (open.length && open.every(function (t) { return t.eta; })) {
      open.forEach(function (t) { if (t.eta > eta) { eta = t.eta; etaTeam = t; } });
    }

    var total = locs.length, done = 0, bad = 0;
    locs.forEach(function (l) {
      if (doneAt[l.loc] === undefined) return;
      done++;
      if (badLoc[l.loc]) bad++;
    });
    var left = total - done;
    var quiet = lastAny ? now - lastAny : 0;
    var paused = done && left && quiet > c.gap * MIN_MS ? Math.floor(quiet / MIN_MS) : 0;

    var cells = {};
    locs.forEach(function (l) {
      var d = doneAt[l.loc] !== undefined;
      cells[l.loc] = {
        s: d ? (badLoc[l.loc] ? 'bad' : 'ok') : again[l.loc] ? 'again' : 'todo',
        at: d ? doneAt[l.loc] : 0, who: d ? Object.keys(whoAt[l.loc]) : [], here: [],
        team: owner[up(l.group)] || owner[l.loc] || '',
      };
    });
    wait.forEach(function (l) {
      if (!cells[l.loc]) cells[l.loc] = { s: 'wait', at: 0, who: [], here: [], team: owner[up(l.group)] || owner[l.loc] || '' };
    });
    var active = 0;
    Object.keys(people).forEach(function (id) {
      var p = people[id];
      if (now - p.at > hereMs) return;
      active++;
      if (cells[p.loc]) cells[p.loc].here.push(p.who);
    });

    var gl = groups(locs.concat(wait)).map(function (g) {
      var out = { group: g.group, zone: g.zone, locs: g.locs.slice().sort(locCmp), total: 0, done: 0, bad: 0, wait: 0, team: owner[up(g.group)] || '' };
      out.locs.forEach(function (l) {
        var st = cells[l].s;
        if (st === 'wait') { out.wait++; return; }
        out.total++;
        if (st === 'ok' || st === 'bad') out.done++;
        if (st === 'bad') out.bad++;
      });
      return out;
    });

    var alerts = [];
    if (o.counting) {
      var running = teams.filter(function (t) { return t.started && t.left > 0; });
      if (running.length && running.every(function (t) { return t.idle >= c.idle; })) {
        alerts.push({ level: 'info', code: 'paused', text: 'ทุกทีมหยุดนับ ' + spanText(Math.min.apply(null, running.map(function (t) { return t.idle; }))) });
      } else {
        running.forEach(function (t) {
          if (t.idle >= c.idle) {
            alerts.push({ level: 'warn', code: 'idle', team: t.id, text: t.name + ' เงียบ ' + spanText(t.idle) + ' ล่าสุดที่ ' + t.last.loc + ' (' + t.last.who + ')' });
          }
        });
      }
      if (firstAny && now - firstAny >= c.idle * MIN_MS) {
        teams.forEach(function (t) {
          if (!t.started && t.left > 0) alerts.push({ level: 'warn', code: 'unstarted', team: t.id, text: t.name + ' ยังไม่เริ่มนับ' });
        });
      }
      /* ทีมที่เสร็จช้าสุด เทียบกับทีมที่ว่างก่อน (เสร็จแล้ว หรือจะเสร็จก่อนนานพอ) */
      if (etaTeam && teams.length > 1) {
        var free = teams.filter(function (t) { return !t.left && t.total; })[0];
        var early = open.filter(function (t) { return t !== etaTeam; }).sort(function (a, b) { return a.eta - b.eta; })[0];
        if (free && eta - now >= c.slow * MIN_MS) {
          alerts.push({ level: 'info', code: 'help', team: etaTeam.id, text: free.name + ' เสร็จแล้ว ย้ายไปช่วย ' + etaTeam.name + ' ได้ (เหลือ ' + etaTeam.left + ' โล)' });
        } else if (!free && early && eta - early.eta >= c.slow * MIN_MS) {
          alerts.push({ level: 'info', code: 'slow', team: etaTeam.id, text: etaTeam.name + ' จะเสร็จช้ากว่า ' + early.name + ' ราว ' + Math.round((eta - early.eta) / MIN_MS) + ' นาที' });
        }
      }
    }
    gl.forEach(function (g) {
      if (g.done >= c.spikeMin && g.bad >= c.spikeBad && g.bad * 100 >= c.spikePct * g.done) {
        alerts.push({
          level: 'warn', code: 'spike', blind: true, group: g.group,
          text: 'แถว ' + g.group + ' ต่างกับสมุด ' + g.bad + ' จาก ' + g.done + ' โล ยอดตั้งต้นของแถวนี้อาจไม่ตรง หรือมีของขยับ',
        });
      }
    });
    var againLeft = Object.keys(again).filter(function (l) { return listed[l] && doneAt[l] === undefined; }).length;
    if (againLeft) alerts.push({ level: 'warn', code: 'again', text: 'โลที่ต้องนับใหม่เหลือ ' + againLeft + ' โล (ของขยับหลังนับวันแรก)' });
    if (total && !left) alerts.push({ level: 'ok', code: 'done', text: 'นับครบทุกโลแล้ว' });
    var rank = { warn: 0, info: 1, ok: 2 };
    alerts = alerts.map(function (a, i) { a.i = i; return a; }).sort(function (a, b) { return rank[a.level] - rank[b.level] || a.i - b.i; });
    alerts.forEach(function (a) { delete a.i; });

    return {
      now: now, total: total, done: done, left: left, pct: pctOf(done, total),
      pace: Math.round(open.reduce(function (sum, t) { return sum + t.pace; }, 0) * 10) / 10,
      eta: eta, etaTeam: etaTeam ? etaTeam.id : '', etaGuess: !!(etaTeam && etaTeam.guess),
      paused: paused, active: active, first: firstAny, last: lastAny,
      acc: { checked: done, ok: done - bad, pct: done ? Math.round((done - bad) * 100 / done) : null },
      teams: teams, groups: gl, cells: cells, alerts: alerts,
    };
  }

  /** kind = ชนิดรอบที่ใช้หน้ากรอกนี้ร่วมกัน เช่น 'mfg' (หน้าเช็คความเสี่ยง MFG) หน้ากรอกเปลี่ยนชื่อหัวตาม ไม่ใส่ = นับสต๊อกใหญ่ */
  /* ลิงก์ที่ส่งใน LINE เปิดในเบราว์เซอร์ของแอป LINE ซึ่งอาจล้างข้อมูลในเครื่องตอนปิด ผลนับที่ยังไม่ส่งหายไปด้วย
     openExternalBrowser=1 ให้ LINE เปิดใน Chrome / Safari แทน เบราว์เซอร์อื่นไม่สนพารามิเตอร์นี้ หน้ากรอกลบออกเองตอนเปิด */
  var EXT_PARAM = 'openExternalBrowser';
  function countLink(pageUrl, scriptUrl, key, roundId, kind) {
    var page = String(pageUrl).split('#')[0];
    if (!new RegExp('[?&]' + EXT_PARAM + '=').test(page)) page += (page.indexOf('?') < 0 ? '?' : '&') + EXT_PARAM + '=1';
    return page + '#u=' + encodeURIComponent(scriptUrl || '') +
      (key ? '&k=' + encodeURIComponent(key) : '') + '&r=' + encodeURIComponent(roundId || '') +
      (kind ? '&m=' + encodeURIComponent(kind) : '');
  }

  function parseLink(hash) {
    var p = new URLSearchParams(String(hash || '').replace(/^#/, ''));
    var u = p.get('u');
    if (!u) return null;
    var o = { url: u, key: p.get('k') || '', round: p.get('r') || '' };
    if (p.get('m')) o.kind = p.get('m');
    return o;
  }

  /* ── ลิงก์ Audit: ทีม Audit ที่นับแยกเอง (ไม่ได้ใช้แอป) ค้นราย SKU ว่า Inventory นับครบไหม นับได้เท่าไหร่ ──
     ผู้ใช้ตอบ 2026-12-03: ไม่ให้เห็นยอดในสมุด · ไม่ขึ้นชื่อคนนับ ขึ้นแค่เวลา · สคริปต์ตัดสองอย่างนี้ออกตั้งแต่ต้นทาง */
  var LOOK_V = 8;   // รุ่นสคริปต์ที่มี st-look / st-look-key (ไม่เพิ่ม API_V งานนับอื่นจะได้ไม่ขึ้นแถบให้ Deploy)
  var LOOK = { DONE: 'นับแล้ว', ZERO: 'นับแล้ว ไม่เจอ', LEFT: 'ยังไม่นับ', WAIT: 'รอวันที่ 2', SKIP: 'ไม่นับรอบนี้' };

  /** ลิงก์ Audit: page#u=URL สคริปต์&a=รหัสลิงก์&r=รอบ (หลัง # ไม่ถูกส่งไปกับการเปิดหน้า) */
  function lookLink(page, url, key, round) {
    /* เปิดจาก LINE ให้ไป Chrome / Safari เหมือนลิงก์คนนับ (เบราว์เซอร์ใน LINE โหลดไฟล์ Excel ไม่ค่อยได้) */
    var p = String(page).split('#')[0];
    if (!new RegExp('[?&]' + EXT_PARAM + '=').test(p)) p += (p.indexOf('?') < 0 ? '?' : '&') + EXT_PARAM + '=1';
    return p + '#u=' + encodeURIComponent(url || '') + '&a=' + encodeURIComponent(key || '') + '&r=' + encodeURIComponent(round || '');
  }

  /** ส่วนหลัง # ของลิงก์ Audit → {url, key, round} หรือ null ถ้าไม่ครบ (demo: = หน้าทดลอง) */
  function parseLookLink(hash) {
    var p = new URLSearchParams(String(hash || '').replace(/^#/, ''));
    var u = p.get('u'), a = p.get('a'), r = p.get('r');
    if (!u || !a || !r || !/^(https?:\/\/|demo:)/.test(u)) return null;
    return { url: u, key: a, round: r };
  }

  /**
   * ดัชนีราย SKU จากคำตอบ st-look (ไม่มียอดในสมุด ไม่มีชื่อคนนับ)
   *   d = {piles: [[โล, SKU, SKU เต็ม, ชื่อ, LOT, PO]], rows: แถวบันทึกนับดิบ, skus, skip, day2, plan: [โลรอบ 2], round,
   *        planSku / plan3Sku: {โล: [SKU]} โลที่รอบ 2 / 3 นับเฉพาะ SKU (สคริปต์รุ่น 11 ส่งมากับ st-look)}
   * โลของ SKU = โลที่สมุดบอกว่ามี + โลที่ Inventory นับเจอ · โลที่นับรอบ 2 แล้วใช้รอบ 2 ทั้งโล (เหมือน finalLines)
   *   ยกเว้นโลที่นับเฉพาะ SKU: SKU นอกรายการที่รอบนั้นไม่ได้กรอก ใช้รอบก่อน (เหมือน carryRows)
   * นับครบ = ไม่เหลือโลที่ยังไม่นับ / รอวันที่ 2 (แถวที่ตั้งไม่นับรอบนี้ไม่นับว่าค้าง)
   * @returns {Array<{k, sku, long, name, qty, n, done, left, wait, skip, recount, full, at, locs: Array<{loc, st, qty, lots, at, pass, recount, extra}>}>}
   */
  function lookIndex(d) {
    var o = d || {};
    var info = {}, canon = {};
    (o.skus || []).forEach(function (s) {
      var long = norm(s[1] || s[0]);
      if (!long) return;
      info[long] = { sku: s[0] || s[1], long: s[1] || s[0], name: s[2] || '' };
      canon[long] = long;
      if (s[0]) canon[norm(s[0])] = long;
    });
    function keyOf(sku, long) { var a = norm(long), b = norm(sku); return canon[a] || canon[b] || a || b; }
    var skip = {};
    (o.skip || []).forEach(function (g) { skip[up(g)] = 1; });
    var day2 = day2Of({ day2: o.day2 });
    var wait = day2Wait(day2);
    var plan = {}, plan3 = {};
    (o.plan || []).forEach(function (l) { plan[up(l)] = 1; });
    (o.plan3 || []).forEach(function (l) { plan3[up(l)] = 1; });
    var r2 = !!(o.round && o.round.pass >= 2), r3 = !!(o.round && o.round.pass >= 3);
    function pOf(e) { return e.pass === 3 ? 3 : e.pass === 2 ? 2 : 1; }
    var raw = (o.rows || []).map(function (r) { return Array.isArray(r) ? fromRow(r) : r; }).filter(function (e) { return e.kind !== 'Audit'; });
    var eff = effective(voidMoved(raw, day2));
    /* นับเฉพาะ SKU: รายการของรอบ 2 / 3 และ SKU ที่คนนับรอบนั้นกรอกจริง (ต่อโล) */
    var sc = { 2: {}, 3: {} }, typed = { 1: {}, 2: {}, 3: {} };
    [[o.planSku, 2], [o.plan3Sku, 3]].forEach(function (x) {
      var m = x[0] && typeof x[0] === 'object' ? x[0] : {};
      Object.keys(m).forEach(function (l) {
        var set = {}, n = 0;
        (Array.isArray(m[l]) ? m[l] : String(m[l] || '').split(',')).forEach(function (c) { var k = norm(c); if (k) { set[k] = 1; n++; } });
        if (n) sc[x[1]][up(l)] = set;
      });
    });
    eff.forEach(function (e) {
      if (e.type !== 'นับ') return;
      var t = typed[pOf(e)], u = up(e.loc);
      [e.sku, e.long].forEach(function (c) { var k = norm(c); if (k) (t[u] = t[u] || {})[k] = 1; });
    });

    var done = { 1: {}, 2: {}, 3: {} }, locAt = { 1: {}, 2: {}, 3: {} };
    eff.forEach(function (e) {
      var u = up(e.loc), p = pOf(e), t = countedAt(e);
      if (!u) return;
      done[p][u] = 1;
      if (t > (locAt[p][u] || 0)) locAt[p][u] = t;
    });
    /* โลที่นับรอบ 3 แล้วใช้ผลรอบ 3 · นับรอบ 2 แล้วใช้รอบ 2 · ไม่งั้นรอบ 1 */
    function passOf(u) { return plan3[u] && done[3][u] ? 3 : plan[u] && done[2][u] ? 2 : 1; }
    /** รอบที่ใช้ของ SKU s ที่โล u: โลนับเฉพาะ SKU แล้ว SKU นี้ไม่อยู่ในรายการ และรอบนั้นไม่ได้กรอก = ถอยไปรอบก่อน */
    function passFor(u, s) {
      var p = passOf(u);
      while (p > 1 && sc[p][u] && !skuIn(sc[p][u], s) && !skuIn(typed[p][u] || {}, s)) p = p === 3 && plan[u] && done[2][u] ? 2 : 1;
      return p;
    }
    function inList(n, u, s) { return !sc[n][u] || skuIn(sc[n][u], s); }

    var sk = {}, order = [];
    function skuOf(k, sku, long, name) {
      var s = sk[k];
      if (!s) {
        var nfo = info[k] || {};
        s = sk[k] = { k: k, sku: nfo.sku || sku || long || k, long: nfo.long || long || sku || k, name: nfo.name || name || '', book: {}, cnt: {} };
        order.push(k);
      }
      if (!s.name && name) s.name = name;
      return s;
    }
    (o.piles || []).forEach(function (p) {
      var k = keyOf(p[1], p[2]), u = up(p[0]);
      if (k && u) skuOf(k, p[1], p[2], p[3]).book[u] = 1;
    });
    eff.forEach(function (e) {
      var u = up(e.loc), k = keyOf(e.sku, e.long);
      if (e.type !== 'นับ' || !u || !k) return;
      var c = skuOf(k, e.sku, e.long, '').cnt;
      (c[u] = c[u] || { 1: [], 2: [], 3: [] })[pOf(e)].push(e);
    });

    return order.map(function (k) {
      var s = sk[k], all = {};
      Object.keys(s.book).forEach(function (u) { all[u] = 1; });
      Object.keys(s.cnt).forEach(function (u) { all[u] = 1; });
      var locs = Object.keys(all).sort(locCmp).map(function (u) {
        var p = passFor(u, s), counted = !!done[p][u];
        var es = (s.cnt[u] && s.cnt[u][p]) || [];
        var by = {}, lots = [];
        es.forEach(function (e) {
          var id = norm(e.lot) + '|' + poKey(e.po);
          if (!by[id]) { by[id] = { lot: String(e.lot == null ? '' : e.lot), po: poBase(e.po), qty: 0 }; lots.push(by[id]); }
          by[id].qty = round3(by[id].qty + (+e.qty || 0));
        });
        lots.sort(function (a, b) { return natCmp(a.lot, b.lot) || natCmp(a.po, b.po); });
        var qty = round3(lots.reduce(function (a, L) { return a + L.qty; }, 0));
        var at = es.reduce(function (m, e) { return Math.max(m, countedAt(e)); }, 0) || (counted ? locAt[p][u] || 0 : 0);
        var st = counted ? (qty > 0 ? LOOK.DONE : LOOK.ZERO) : skip[up(parseLoc(u).group)] ? LOOK.SKIP : wait(u) ? LOOK.WAIT : LOOK.LEFT;
        return { loc: u, st: st, qty: counted ? qty : null, lots: lots, at: at, pass: counted ? p : 0,
          recount: r2 && !!plan[u] && !done[2][u] && inList(2, u, s) || r3 && !!plan3[u] && !done[3][u] && inList(3, u, s), extra: !s.book[u] };
      });
      var cnt = function (st) { return locs.filter(function (l) { return l.st === st; }).length; };
      var left = cnt(LOOK.LEFT), wt = cnt(LOOK.WAIT), sp = cnt(LOOK.SKIP);
      return {
        k: k, sku: s.sku, long: s.long, name: s.name,
        qty: round3(locs.reduce(function (a, l) { return a + (l.qty || 0); }, 0)),
        n: locs.length, done: locs.length - left - wt - sp, left: left, wait: wt, skip: sp,
        recount: locs.filter(function (l) { return l.recount; }).length,
        full: !left && !wt, at: locs.reduce(function (m, l) { return Math.max(m, l.at); }, 0), locs: locs,
      };
    }).sort(function (a, b) { return natCmp(a.sku, b.sku) || natCmp(a.long, b.long); });
  }

  /**
   * ค้นในดัชนีราย SKU
   *   หลายบรรทัด / คั่นด้วย , ; (วางรายการจาก Excel) = รายการ SKU ตรงตัว เรียงตามที่วาง ที่ไม่เจออยู่ใน miss
   *   คำเดียวหรือหลายคำคั่นด้วยช่องว่าง = ทุกคำต้องอยู่ใน SKU / SKU เต็ม / ชื่อ (ตรงตัวขึ้นก่อน)
   *     ถ้าไม่เจอเลยแต่ทุกคำเป็นรหัส SKU = รายการ SKU เหมือนวาง
   * @returns {{rows: Array, miss: string[], list: boolean}}
   */
  function lookFind(index, q) {
    var list = index || [];
    var text = String(q == null ? '' : q).trim();
    if (!text) return { rows: list, miss: [], list: false };
    var exact = {};
    list.forEach(function (s) { [s.sku, s.long, s.k].forEach(function (v) { var n = norm(v); if (n && !exact[n]) exact[n] = s; }); });
    function asList(words) {
      var rows = [], miss = [], seen = {};
      words.forEach(function (w) {
        var hit = exact[norm(w)];
        if (!hit) { if (miss.indexOf(w) < 0) miss.push(w); return; }
        if (!seen[hit.k]) { seen[hit.k] = 1; rows.push(hit); }
      });
      return { rows: rows, miss: miss, list: true };
    }
    if (/[\n,;\t]/.test(text)) return asList(text.split(/[\n,;\t]+/).map(function (w) { return w.trim(); }).filter(Boolean));
    var words = norm(text).split(' ').filter(Boolean);
    var rows = list.filter(function (s) {
      var hay = norm([s.sku, s.long, s.name].join(' '));
      return words.every(function (w) { return hay.indexOf(w) !== -1; });
    });
    if (!rows.length && words.length > 1 && words.every(function (w) { return exact[w]; })) return asList(words);
    var one = words.length === 1 ? exact[words[0]] : null;
    if (one) rows = [one].concat(rows.filter(function (s) { return s !== one; }));
    return { rows: rows, miss: [], list: false };
  }

  /**
   * Excel ให้ทีม Audit กระทบยอด: เฉพาะ SKU ที่ค้น / วางรายการไว้ (rows จาก lookFind) ตัวเลข = ที่ทีม Inventory นับได้
   * ไม่มียอดในสมุด ไม่มีชื่อคนนับ (ดัชนีไม่มีของพวกนี้อยู่แล้ว) · o = {miss: SKU ที่วางมาแต่ไม่มีในรอบ, round, at: เวลาที่อัปเดต (ms)}
   * → [{name, aoa, cols}] สามชีต: ราย SKU · ราย Location (หนึ่งแถวต่อ LOT/PO) · อ่านก่อน
   */
  function lookSheet(rows, o) {
    o = o || {};
    var when = function (ms) { var t = thaiTime(ms); return t.d ? t.d + ' ' + t.t.slice(0, 5) : ''; };
    var stText = function (s) {
      var main = s.full ? 'นับครบ' : !s.left ? 'รอวันที่ 2 · ' + s.wait + ' โล' : 'ค้าง ' + (s.left + s.wait) + ' โล';
      if (s.recount) main += ' · รอนับซ้ำ ' + s.recount + ' โล';
      if (s.skip) main += ' · ไม่นับรอบนี้ ' + s.skip + ' โล';
      return main;
    };
    var sku = [['SKU', 'SKU เต็ม', 'ชื่อสินค้า', 'Inventory นับได้', 'โลที่นับแล้ว', 'โลทั้งหมด', 'สถานะ', 'นับล่าสุด']];
    var loc = [['SKU', 'SKU เต็ม', 'ชื่อสินค้า', 'Location', 'LOT', 'PO', 'นับได้', 'สถานะโล', 'รอบที่นับ', 'เวลานับ', 'หมายเหตุ']];
    (rows || []).forEach(function (s) {
      sku.push([s.sku, s.long, s.name, s.qty, s.done, s.n - s.skip, stText(s), when(s.at)]);
      s.locs.forEach(function (l) {
        var note = [l.recount ? 'รอนับซ้ำ' : '', l.extra && l.qty ? 'นอกสมุด (นับเจอโลที่สมุดไม่มี)' : ''].filter(Boolean).join(' · ');
        var head = [s.sku, s.long, s.name, l.loc];
        var tail = [l.st, l.pass || '', when(l.at), note];
        if (!l.lots.length) loc.push(head.concat(['', '', l.qty === null ? '' : l.qty]).concat(tail));
        l.lots.forEach(function (x) { loc.push(head.concat([x.lot, x.po, x.qty]).concat(tail)); });
      });
    });
    (o.miss || []).forEach(function (m) { sku.push([m, '', '', '', '', '', 'ไม่มีในรอบนี้ (สมุดไม่มี และ Inventory ไม่ได้นับเจอ)', '']); });
    var r = o.round || {};
    var info = [
      ['ผลนับสต๊อก สำหรับทีม Audit กระทบยอด'],
      ['รอบนับ', (r.name || '') + (r.id ? ' (' + r.id + ')' : '')],
      ['สถานะรอบ', r.status || ''],
      ['ข้อมูล ณ', when(o.at)],
      ['SKU ในไฟล์', (rows || []).length + (o.miss && o.miss.length ? ' (ไม่มีในรอบ ' + o.miss.length + ')' : '')],
      [],
      ['อ่านตัวเลข'],
      ['', 'ตัวเลข = ที่ทีม Inventory นับได้ ไม่ใช่ยอดในสมุด'],
      ['', 'โลที่นับซ้ำแล้ว (รอบ 2 หรือ 3) ใช้ตัวเลขรอบล่าสุด'],
      ['', 'นับครบ = ทุกโลของ SKU นี้นับแล้ว · ค้าง = ยังมีโลที่ยังไม่นับ ตัวเลขยังไม่ใช่ยอดสุดท้าย'],
      ['', 'โลของ SKU = โลที่สมุดบอกว่ามี กับโลที่ Inventory นับเจอ · นับแล้ว ไม่เจอ = ไปนับแล้วไม่มีของ'],
      ['', 'รอนับซ้ำ = หัวหน้าส่งนับรอบ 2/3 ตัวเลขโลนี้อาจเปลี่ยน โหลดไฟล์ใหม่ทีหลังได้'],
    ];
    return [
      { name: 'ราย SKU', aoa: sku, cols: [12, 16, 30, 12, 10, 10, 30, 16] },
      { name: 'ราย Location', aoa: loc, cols: [12, 16, 30, 12, 8, 16, 9, 14, 8, 16, 26] },
      { name: 'อ่านก่อน', aoa: info, cols: [14, 70] },
    ];
  }

  /* ── วิเคราะห์ผลนับ (ขั้นที่ 2) ───────────────────────────────────────── */

  var G = {
    SHORT: 'ขาด', OVER: 'เกิน', MOVED: 'วางผิดโล', LOTPO: 'LOT/PO ผิด', TYPO: 'น่าจะพิมพ์ผิด',
    LEFT: 'ยังไม่นับ', AUDIT: 'Inv≠บัญชี', OK: 'ตรง',
  };
  /* ลำดับชิปบนหน้า เรื่องที่ต้องลงมือก่อนอยู่หน้า */
  var GROUPS = [G.SHORT, G.OVER, G.MOVED, G.LOTPO, G.TYPO, G.LEFT, G.AUDIT];
  /* ชื่อกลุ่มเดิมที่อาจค้างอยู่ในค่าที่บันทึกไว้ (ทีม Audit เปลี่ยนชื่อเรียกเป็นบัญชี) */
  var OLD_G = { 'Inv≠Audit': G.AUDIT };
  /** ชื่อประเภททีมที่ขึ้นบนจอ ค่าในชีตยังเป็น 'Audit' เหมือนเดิม (สคริปต์ตรวจค่านี้) */
  function kindName(k) { return k === 'Audit' ? 'บัญชี' : String(k == null ? '' : k); }

  /** ระยะแก้ไขระหว่างสองรหัส (เพิ่ม ลบ เปลี่ยนตัวอักษร) หยุดนับเมื่อเกิน max */
  function editDist(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    var prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i];
      var low = i;
      for (j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
        if (cur[j] < low) low = cur[j];
      }
      if (low > max) return max + 1;
      prev = cur;
    }
    return prev[b.length];
  }

  /** รหัสสองตัวที่ต่างกันแค่พิมพ์พลาดนิดเดียว (ตกหล่น สลับ กดผิดหนึ่งสองตัว) */
  function similarCode(a, b) {
    if (!a || !b || a === b) return false;
    var max = Math.min(a.length, b.length) >= 8 ? 2 : 1;
    return editDist(a, b, max) <= max;
  }

  /**
   * จำนวนที่น่าจะพิมพ์ผิดจากจำนวนจริง: สลับเลขติดกัน (12 ↔ 21), ศูนย์เกิน/ขาด (5 ↔ 50),
   * กดผิดหลักหน้าหนึ่งหลัก (25 ↔ 85) — หลักสุดท้ายต่างกันไม่นับ (15 ↔ 12 มักขาดจริง ไม่ใช่พิมพ์ผิด)
   * เลขหลักเดียวไม่นับ เพราะต่างกันจริงบ่อยกว่า
   */
  function qtyTypo(a, b) {
    if (!(a > 0) || !(b > 0) || a === b) return false;
    if (a === b * 10 || b === a * 10) return true;
    var x = String(a), y = String(b);
    if (x.length !== y.length || x.length < 2) return false;
    var diff = [];
    for (var i = 0; i < x.length; i++) if (x.charAt(i) !== y.charAt(i)) diff.push(i);
    if (diff.length === 1) return diff[0] < x.length - 1;
    return diff.length === 2 && diff[1] === diff[0] + 1 && x.charAt(diff[0]) === y.charAt(diff[1]) && x.charAt(diff[1]) === y.charAt(diff[0]);
  }

  /**
   * เทียบยอดนับกับยอดในสมุด แล้วแยกเป็นกลุ่มปัญหาให้หัวหน้าลงมือได้ทีละกลุ่ม
   *
   * in = {
   *   piles   ยอดตั้งต้น [[Location, SKU, SKU เต็ม, ชื่อ, LOT, PO, ยอด, เปิดขาย]]
   *   entries แถวบันทึกนับทั้งหมด (fromRow) ยังไม่ตัดแถวที่ถูกแทน
   *   teams   ทีมของรอบ  locs = Location ที่ต้องนับ [{loc, group, zone}] (ไม่รวมแถวที่ตั้งไม่นับ)
   *   skus    [[SKU, SKU เต็ม, ชื่อ]]  skip = แถวที่ไม่นับ (โลในแถวพวกนี้ไม่เอามาคิด)  pass = รอบนับ
   *   only    (รอบ 2) คิดเฉพาะโลในรายการนี้ โลอื่นไม่ได้นับซ้ำ ไม่ต้องขึ้นว่ายังไม่นับ
   * }
   *
   * ยอด Inventory ของโลหนึ่ง = แถวของทีมที่ได้แถวนั้น ถ้าทีมนั้นไม่ได้นับ ใช้ทีม Inventory อื่นที่นับ
   * (ไม่รวมสองทีม ไม่งั้นโลที่ถูกนับซ้ำจะกลายเป็นเกินสองเท่า)
   *
   * จับคู่ตามลำดับ ส่วนที่อธิบายได้แล้วไม่ถูกนับซ้ำในขั้นถัดไป
   *   1. LOT/PO ผิด   — โลเดียวกัน SKU เดียวกัน ขาดใน LOT/PO หนึ่ง เกินในอีก LOT/PO
   *   2. พิมพ์ผิด     — จำนวนหน้าตาเหมือนพิมพ์พลาด (12 ↔ 21) หรือ SKU เกือบเหมือน SKU ที่ขาดในโลเดียวกัน
   *                     หรือ SKU ที่ไม่มีในคลังเลย
   *   3. วางผิดโล     — SKU เดียวกันขาดที่โลหนึ่ง เกินอีกโล (แถวเดียวกันก่อน แล้วโซนเดียวกัน แล้วที่ไหนก็ได้)
   *   4. ที่เหลือ      — ขาด / เกิน
   * Inv≠Audit แยกอีกรายการ: โลที่ Audit สุ่ม แล้วตัวเลขไม่ตรงกับ Inventory (ไม่สนยอดในสมุด)
   *
   * @returns {{lines, audit, counts, totals, hot, people, done, auditRows, multi}}
   *   multi = [{loc, kind, who}] โลที่มีหลายคนนับในงานเดียวกัน (Inventory ทีมที่ได้โลนั้น / Audit)
   *   done = โลที่ Inventory นับแล้ว  auditRows = {แถว: {checked, bad}} Audit ตรวจกี่โล ไม่ตรงกี่โล
   */
  function analyze(input) {
    var o = input || {};
    var pass = o.pass || 1;
    var skip = {};
    (o.skip || []).forEach(function (g) { skip[up(g)] = 1; });
    var later = day2Wait(o.day2 || null);   // นับ 2 วัน: โลที่รอวันที่ 2 ยังไม่เอามาคิด ยอดในสมุดยังขยับอยู่
    var only = null;
    if (o.only) { only = {}; o.only.forEach(function (l) { only[up(l)] = 1; }); }
    var info = {}, canon = {};
    (o.skus || []).forEach(function (s) {
      var long = norm(s[1] || s[0]);
      if (!long) return;
      info[long] = { sku: s[0] || s[1], long: s[1] || s[0], name: s[2] || '' };
      canon[long] = long;
      if (s[0]) canon[norm(s[0])] = long;
    });
    function keyOf(sku, long) {
      var a = norm(long), b = norm(sku);
      return canon[a] || canon[b] || a || b;
    }
    function infoOf(k, sku, long) { return info[k] || { sku: sku || long || k, long: long || sku || k, name: '' }; }

    /* ทีม Inventory ที่ได้แต่ละแถว ใช้เลือกว่ายอดของโลมาจากทีมไหน */
    var owner = {}, teamName = {};
    teamsOf(o.teams, pass).forEach(function (t) {
      teamName[t.id] = t.name || t.id;
      if (t.kind !== 'Audit') (t.zones || []).forEach(function (z) { owner[up(z)] = t.id; });
    });

    var listed = {}, universe = {}, meta = {};
    /* แถวของโลตามรายการโลของรอบ (แร็คแยกชั้นบน = R1 บน) ทีมได้งานเป็นแถวพวกนี้ */
    var gOf = grouper(o.locs);
    /* แถวที่ตั้งไม่นับ: ไม่เอามาวิเคราะห์ แต่เก็บยอดสมุดไว้ ยอดสุดท้ายยกยอดนี้ไปสมุดใหม่ (ไม่งั้นของทั้งแถวหายจากสมุดใหม่) */
    function skipped(loc) {
      var u = up(loc);
      return !!u && !only && !!skip[gOf(u)];
    }
    function touch(loc) {
      var u = up(loc);
      if (!u) return null;
      var p = parseLoc(u), g = gOf(u);
      if (skip[g] || (only && !only[u]) || later(u)) return null;
      if (!universe[u]) { universe[u] = 1; meta[u] = { zone: p.zone, group: g, level: p.level }; }
      return u;
    }
    (o.locs || []).forEach(function (l) { var u = touch(l.loc); if (u) listed[u] = 1; });

    /* ยอดในสมุด · PO เทียบด้วยเลขหลัก (poKey): กอง -01 กับ -02 ของ SKU LOT เดียวกันในโลเดียวกันรวมเป็นกองเดียว
       ช่อง PO ที่แสดง = PO เต็มตามสมุดถ้ามีใบเดียว (ไฟล์ปรับยอดลงสมุดได้ตรงกอง) หลายใบ = เลขหลัก
       full = ราย SKU|LOT|เลขหลัก ทั้งคลังมี PO เต็มอะไรบ้าง ใช้เติมเลขต่อท้ายให้กองที่นับเจอแต่สมุดไม่มีในโลนั้น */
    var book = {}, skipBook = {}, full = {};
    function seenPo(m, po, qty) {
      var t = String(po == null ? '' : po).trim(), n = norm(t);
      if (!m[n]) m[n] = { po: t, qty: 0 };
      m[n].qty = round3(m[n].qty + qty);
    }
    (o.piles || []).forEach(function (p) {
      var k0 = keyOf(p[1], p[2]), f = full[k0 + '|' + norm(p[4]) + '|' + poKey(p[5])] = full[k0 + '|' + norm(p[4]) + '|' + poKey(p[5])] || {};
      seenPo(f, p[5], 0);
      var u = touch(p[0]);
      if (!u && !skipped(p[0])) return;
      var k = k0, lot = norm(p[4]), po = poKey(p[5]);
      var id = k + '|' + lot + '|' + po;
      var b = u ? (book[u] = book[u] || {}) : (skipBook[up(p[0])] = skipBook[up(p[0])] || {});
      if (!b[id]) b[id] = { k: k, sku: p[1], long: p[2], name: p[3], lot: String(p[4] || ''), po: String(p[5] || ''), qty: 0, parts: {} };
      b[id].qty = round3(b[id].qty + (+p[6] || 0));
      seenPo(b[id].parts, p[5], +p[6] || 0);
      if (p[3] && !info[k]) info[k] = { sku: p[1] || p[2], long: p[2] || p[1], name: p[3] };
    });
    /* กองที่รวมหลาย PO เต็ม: แสดงเลขหลัก หมายเหตุบอกยอดแยกตามสมุด · ใบเดียว: id แบบเดิม (PO เต็ม) ให้ยอดที่หัวหน้าแก้ไว้ก่อนหน้ายังตามเจอ */
    [book, skipBook].forEach(function (m) {
      Object.keys(m).forEach(function (u) {
        Object.keys(m[u]).forEach(function (id) {
          var b = m[u][id], ps = Object.keys(b.parts).map(function (n) { return b.parts[n]; });
          if (ps.length > 1) {
            b.po = poBase(ps[0].po);
            b.split = 'สมุดแยก ' + ps.sort(function (x, y) { return natCmp(x.po, y.po); }).map(function (x) { return x.po + ' = ' + f3(x.qty); }).join(', ') + ' (PO เดียวกันที่ทยอยรับ รวมแล้ว)';
          } else if (ps.length === 1 && norm(ps[0].po) !== poKey(ps[0].po)) b.old = b.k + '|' + norm(b.lot) + '|' + norm(ps[0].po);
          delete b.parts;
        });
      });
    });
    /** PO ที่แสดงของกองที่นับเจอแต่สมุดไม่มีในโลนั้น: PO เต็มตามที่พิมพ์ถ้ามีในสมุด · ทั้งคลังมี PO เต็มใบเดียว = ใบนั้น · ไม่งั้นเลขหลัก */
    function poShow(k, lot, typed) {
      var f = full[k + '|' + norm(lot) + '|' + poKey(typed)], t = String(typed == null ? '' : typed).trim();
      if (!f) return poBase(t);
      if (f[norm(t)]) return f[norm(t)].po;
      var ks = Object.keys(f);
      return ks.length === 1 ? f[ks[0]].po : poBase(t);
    }

    /* ยอดนับ แยก Inventory กับ Audit */
    var eff = effective(o.entries).filter(function (e) { return (e.pass || 1) === pass; });
    var byLoc = {};
    eff.forEach(function (e) {
      var u = touch(e.loc);
      if (!u) return;
      (byLoc[u] = byLoc[u] || []).push(e);
    });
    var inv = {}, aud = {}, invDone = {}, audDone = {}, invTeam = {}, invWho = {}, audWho = {};
    function add(map, u, e) {
      if (e.type !== 'นับ') return;
      var k = keyOf(e.sku, e.long), lot = norm(e.lot), po = poKey(e.po);
      var id = k + '|' + lot + '|' + po;
      var m = (map[u] = map[u] || {});
      if (!m[id]) m[id] = { k: k, sku: e.sku, long: e.long, lot: String(e.lot || ''), po: String(e.po || ''), qty: 0, who: {} };
      m[id].qty = round3(m[id].qty + (+e.qty || 0));
      m[id].who[e.who || '?'] = 1;
    }
    Object.keys(byLoc).forEach(function (u) {
      var list = byLoc[u];
      var invRows = list.filter(function (e) { return e.kind !== 'Audit'; });
      var mine = owner[u] || owner[up(meta[u].group)];
      var pick = invRows.filter(function (e) { return e.team === mine; });
      if (!pick.length && invRows.length) {
        var first = invRows[0].team;
        pick = invRows.filter(function (e) { return e.team === first; });
      }
      if (pick.length) {
        invDone[u] = 1;
        invTeam[u] = pick[0].team;
        invWho[u] = {};
        pick.forEach(function (e) { invWho[u][e.who || '?'] = 1; add(inv, u, e); });
      }
      var a = list.filter(function (e) { return e.kind === 'Audit'; });
      if (a.length) {
        audDone[u] = 1;
        audWho[u] = {};
        a.forEach(function (e) { audWho[u][e.who || '?'] = 1; add(aud, u, e); });
      }
    });

    /* โลที่มีหลายคนนับในงานเดียวกัน ยอดรวมทุกคน ถ้านับกองเดียวกันซ้ำ ยอดจะเกินเป็นสองเท่า
       โลพื้นใหญ่ที่แบ่งกันนับคนละกองก็ขึ้นด้วย จึงเป็นแค่ธงให้ดู ไม่ใช่ผิดแน่ ๆ */
    var multi = [];
    [[invWho, 'Inventory'], [audWho, 'Audit']].forEach(function (x) {
      Object.keys(x[0]).forEach(function (u) {
        var w = Object.keys(x[0][u]).filter(function (n) { return n && n !== '?'; }).sort(natCmp);
        if (w.length > 1) multi.push({ loc: u, kind: x[1], who: w });
      });
    });
    multi.sort(function (p, q) { return locCmp(p.loc, q.loc) || natCmp(p.kind, q.kind); });

    var lines = [];
    function line(u, id, b, c, a) {
      var src = b || c || a;
      var k = src.k;
      var nfo = infoOf(k, src.sku, src.long);
      var p = meta[u];
      var L = {
        id: u + '|' + id, loc: u, zone: p.zone, row: p.group, level: p.level,
        k: k, sku: nfo.sku, long: nfo.long, name: nfo.name, lot: src.lot, po: b ? b.po : poShow(k, src.lot, src.po), pk: id.slice(id.lastIndexOf('|') + 1),
        book: b ? b.qty : 0, inv: c ? c.qty : (invDone[u] ? 0 : null), aud: audDone[u] ? (a ? a.qty : 0) : null,
        team: invTeam[u] || owner[u] || owner[up(p.group)] || '', who: c ? Object.keys(c.who) : Object.keys(invWho[u] || {}),
        known: !!info[k], pairs: [], left: 0, group: '', note: '',
      };
      if (b && b.old) L.old = u + '|' + b.old;
      if (b && b.split) L.split = b.split;
      L.diff = L.inv === null ? null : round3(L.inv - L.book);
      L.left = L.diff === null ? 0 : Math.abs(L.diff);
      lines.push(L);
      return L;
    }

    Object.keys(universe).sort(locCmp).forEach(function (u) {
      var b = book[u] || {}, c = inv[u] || {}, a = aud[u] || {};
      var ids = Object.keys(b).concat(Object.keys(c).filter(function (id) { return !b[id]; }));
      if (!invDone[u]) {
        if (!listed[u] && !ids.length) return;
        if (!ids.length) { var e = line(u, '', { k: '', sku: '', long: '', lot: '', po: '', qty: 0 }); e.group = G.LEFT; e.sku = ''; e.long = ''; return; }
        ids.forEach(function (id) { line(u, id, b[id], null, a[id]).group = G.LEFT; });
        return;
      }
      ids.forEach(function (id) { line(u, id, b[id], c[id], a[id]); });
    });

    var open = lines.filter(function (L) { return L.diff !== null && L.diff !== 0; });
    function shorts() { return open.filter(function (L) { return L.diff < 0 && L.left > 0; }); }
    function overs() { return open.filter(function (L) { return L.diff > 0 && L.left > 0; }); }
    function pair(s, x, group, qty) {
      var m = round3(Math.min(qty === undefined ? Math.min(s.left, x.left) : qty, s.left, x.left));
      if (!(m > 0)) return;
      s.left = round3(s.left - m); x.left = round3(x.left - m);
      s.pairs.push({ group: group, qty: m, loc: x.loc, sku: x.sku, lot: x.lot, po: x.po, id: x.id });
      x.pairs.push({ group: group, qty: m, loc: s.loc, sku: s.sku, lot: s.lot, po: s.po, id: s.id });
    }

    /* 1. LOT/PO ผิด: โลเดียวกัน SKU เดียวกัน */
    shorts().forEach(function (s) {
      overs().forEach(function (x) { if (s.left > 0 && x.loc === s.loc && x.k === s.k) pair(s, x, G.LOTPO); });
    });

    /* 2. พิมพ์ผิด: จำนวนที่หน้าตาเหมือนพิมพ์พลาดของกองเดียวกัน */
    open.forEach(function (L) {
      if (L.left > 0 && L.book > 0 && L.inv > 0 && L.left === Math.abs(L.diff) && qtyTypo(L.book, L.inv)) {
        L.typo = 'จำนวน'; L.typoHint = f3(L.book); L.left = 0;
      }
    });
    /* SKU เกือบเหมือน SKU ที่ขาดในโลเดียวกัน จำนวนเท่ากัน */
    overs().forEach(function (x) {
      shorts().forEach(function (s) {
        if (x.left > 0 && s.loc === x.loc && s.left === x.left &&
          (similarCode(norm(x.long), norm(s.long)) || similarCode(norm(x.sku), norm(s.sku)))) {
          pair(s, x, G.TYPO);
          x.typoHint = s.sku;
        }
      });
    });

    /* 3. วางผิดโล: แถวเดียวกันก่อน แล้วโซนเดียวกัน แล้วที่ไหนก็ได้ LOT/PO ตรงกันมาก่อน */
    /* แถวเดียวกัน = แร็คเดียวกัน (R1 กับ R1 บน ติดกัน ของตกชั้นก็นับเป็นแถวเดียวกัน) */
    [function (s, x) { return baseGroup(x.row) === baseGroup(s.row) && x.lot === s.lot && x.pk === s.pk; },
      function (s, x) { return baseGroup(x.row) === baseGroup(s.row); },
      function (s, x) { return x.zone === s.zone && x.lot === s.lot && x.pk === s.pk; },
      function (s, x) { return x.zone === s.zone; },
      function (s, x) { return x.lot === s.lot && x.pk === s.pk; },
      function () { return true; }].forEach(function (near) {
      shorts().forEach(function (s) {
        overs().forEach(function (x) { if (s.left > 0 && x.loc !== s.loc && x.k === s.k && near(s, x)) pair(s, x, G.MOVED); });
      });
    });

    /* SKU ที่ไม่มีในคลังเลย ไม่มีทางมาจากโลอื่น = พิมพ์ผิดแน่ ๆ */
    overs().forEach(function (x) { if (!x.known && x.left > 0) { x.typo = 'SKU'; } });

    /* 4. ตั้งกลุ่ม: ส่วนที่อธิบายได้มากที่สุดชนะ ส่วนที่เหลือบอกไว้ในหมายเหตุ */
    open.forEach(function (L) {
      var by = {};
      L.pairs.forEach(function (p) { by[p.group] = round3((by[p.group] || 0) + p.qty); });
      if (L.typo === 'จำนวน') by[G.TYPO] = Math.abs(L.diff);
      if (L.typo === 'SKU') by[G.TYPO] = round3((by[G.TYPO] || 0) + L.left);
      var rest = L.typo === 'SKU' ? 0 : L.left;
      var best = '', bestQ = 0;
      Object.keys(by).forEach(function (g) { if (by[g] > bestQ) { best = g; bestQ = by[g]; } });
      L.group = best && bestQ >= rest ? best : (L.diff < 0 ? G.SHORT : G.OVER);
      L.note = noteOf(L, by, rest);
    });
    lines.forEach(function (L) {
      if (!L.group) L.group = G.OK;
      if (L.group === G.LEFT) L.note = L.sku ? 'ยังไม่มีใครนับโลนี้' : 'โลนี้ยังไม่ถูกนับ (ในสมุดว่าง)';
      if (L.split) L.note = (L.note ? L.note + ' · ' : '') + L.split;
      L.fix = fixOf(L, teamName);
    });

    /* Inv≠Audit: เทียบตัวเลขสองฝั่งในโลที่ Audit สุ่ม ไม่ดูยอดในสมุด */
    var audit = [];
    var stat = {}, auditRows = {};
    Object.keys(audDone).sort(locCmp).forEach(function (u) {
      if (!invDone[u]) return;
      var c = inv[u] || {}, a = aud[u] || {}, b = book[u] || {};
      var ids = Object.keys(c).concat(Object.keys(a).filter(function (id) { return !c[id]; }));
      var bad = false;
      ids.forEach(function (id) {
        var ci = c[id] ? c[id].qty : 0, ai = a[id] ? a[id].qty : 0;
        if (ci === ai) return;
        bad = true;
        var src = c[id] || a[id], nfo = infoOf(src.k, src.sku, src.long), p = meta[u];
        audit.push({
          id: 'A|' + u + '|' + id, group: G.AUDIT, loc: u, zone: p.zone, row: p.group, level: p.level,
          k: src.k, sku: nfo.sku, long: nfo.long, name: nfo.name, lot: src.lot, po: b[id] ? b[id].po : poShow(src.k, src.lot, src.po),
          book: b[id] ? b[id].qty : 0, inv: ci, aud: ai, diff: round3(ci - ai),
          team: invTeam[u], who: Object.keys(invWho[u] || {}), auditor: Object.keys(audWho[u] || {}),
          note: 'Inventory ' + f3(ci) + ' · บัญชี ' + f3(ai), fix: 'นับรอบ 2 โดยทีมอื่น', pairs: [],
        });
      });
      var ar = auditRows[meta[u].group] = auditRows[meta[u].group] || { checked: 0, bad: 0 };
      ar.checked++;
      if (bad) ar.bad++;
      /* นับต่อคน: คนที่นับโลนี้ (Inventory) ถูก Audit ตรวจกี่โล ไม่ตรงกี่โล */
      Object.keys(invWho[u] || {}).forEach(function (w) {
        var key = invTeam[u] + '|' + w;
        var s = stat[key] = stat[key] || { team: invTeam[u], teamName: teamName[invTeam[u]] || invTeam[u], who: w, checked: 0, bad: 0 };
        s.checked++;
        if (bad) s.bad++;
      });
    });
    var people = Object.keys(stat).map(function (k) {
      var s = stat[k]; s.pct = Math.round(s.bad * 100 / s.checked); return s;
    }).sort(function (a, b) { return b.pct - a.pct || b.bad - a.bad || natCmp(a.who, b.who); });

    /* จุดที่ผิดบ่อย: แถวและชั้น */
    var hotMap = {};
    lines.concat(audit).forEach(function (L) {
      if (L.group === G.OK || L.group === G.LEFT) return;
      var key = L.row + '|' + (L.zone === 'R' ? L.level : 0);
      var h = hotMap[key] = hotMap[key] || { row: L.row, level: L.zone === 'R' ? L.level : 0, n: 0, locs: {} };
      h.n++; h.locs[L.loc] = 1;
    });
    var hot = Object.keys(hotMap).map(function (k) { var h = hotMap[k]; h.locs = Object.keys(h.locs).length; return h; })
      .sort(function (a, b) { return b.n - a.n || groupCmp(a.row, b.row) || a.level - b.level; });

    var counts = {};
    GROUPS.concat([G.OK]).forEach(function (g) { counts[g] = { n: 0, qty: 0, locs: 0 }; });
    var locSeen = {};
    lines.concat(audit).forEach(function (L) {
      var c = counts[L.group];
      c.n++;
      c.qty = round3(c.qty + Math.abs(L.diff || (L.group === G.LEFT ? L.book : 0)));
      if (!locSeen[L.group + L.loc]) { locSeen[L.group + L.loc] = 1; c.locs++; }
    });
    var totals = { book: 0, inv: 0, diff: 0, locs: Object.keys(listed).length, counted: 0 };
    lines.forEach(function (L) {
      if (L.inv === null) return;
      totals.book = round3(totals.book + L.book);
      totals.inv = round3(totals.inv + L.inv);
    });
    totals.diff = round3(totals.inv - totals.book);
    totals.counted = Object.keys(invDone).filter(function (u) { return listed[u]; }).length;

    var skipLines = [];
    Object.keys(skipBook).sort(locCmp).forEach(function (u) {
      var p = parseLoc(u);
      Object.keys(skipBook[u]).forEach(function (id) {
        var b = skipBook[u][id], nfo = infoOf(b.k, b.sku, b.long);
        if (!b.qty) return;
        skipLines.push({ id: u + '|' + id, loc: u, zone: p.zone, row: gOf(u), level: p.level, k: b.k, sku: nfo.sku, long: nfo.long, name: nfo.name || b.name || '', lot: b.lot, po: b.po, book: b.qty, old: b.old ? u + '|' + b.old : '', note: b.split || '' });
      });
    });

    return {
      lines: lines, audit: audit, counts: counts, totals: totals, hot: hot, people: people, teamName: teamName,
      done: Object.keys(invDone).sort(locCmp), auditRows: auditRows, multi: multi, skipped: skipLines,
    };
  }

  function f3(n) { return String(round3(+n || 0)); }

  function noteOf(L, by, rest) {
    var parts = [];
    var dir = L.diff < 0 ? 'ขาด' : 'เกิน';
    parts.push(dir + ' ' + f3(Math.abs(L.diff)));
    L.pairs.forEach(function (p) {
      if (p.group === G.LOTPO) parts.push('LOT/PO ' + (p.lot || '-') + ' / ' + (p.po || '-') + (L.diff < 0 ? ' เกิน ' : ' ขาด ') + f3(p.qty));
      else if (p.group === G.MOVED) parts.push((L.diff < 0 ? 'เจอที่ ' : 'น่าจะมาจาก ') + p.loc + ' ' + f3(p.qty));
      else if (p.group === G.TYPO) parts.push(L.diff < 0 ? 'อาจกรอกเป็น ' + p.sku : 'น่าจะเป็น ' + p.sku);
    });
    if (L.typo === 'จำนวน') parts.push('นับได้ ' + f3(L.inv) + ' หน้าตาเหมือนพิมพ์ ' + f3(L.book) + ' ผิด');
    if (L.typo === 'SKU') parts.push('SKU นี้ไม่มีในคลัง');
    if (rest > 0 && L.pairs.length) parts.push(dir + 'อีก ' + f3(rest));
    return parts.join(' · ');
  }

  function fixOf(L, teamName) {
    var moved = L.pairs.filter(function (p) { return p.group === G.MOVED; })[0];
    switch (L.group) {
      case G.SHORT: return 'นับซ้ำรอบ 2 · ถ้ายังขาด เช็คขาย/เบิกที่ยังไม่ลงสมุด';
      case G.OVER: return 'นับซ้ำรอบ 2 · ถ้ายังเกิน เช็ครับเข้า/ย้ายที่ยังไม่ลงสมุด';
      case G.MOVED: return L.diff < 0
        ? 'ย้ายของจาก ' + moved.loc + ' กลับมา ' + L.loc + ' หรือลงสมุดย้าย ' + L.loc + ' → ' + moved.loc + ' × ' + f3(moved.qty)
        : 'ย้ายของกลับ ' + moved.loc + ' หรือลงสมุดย้าย ' + moved.loc + ' → ' + L.loc + ' × ' + f3(moved.qty);
      case G.LOTPO: return 'ดูป้าย LOT/PO ที่กองอีกครั้ง ถ้าป้ายถูก แก้ LOT/PO ในสมุดให้ตรง';
      case G.TYPO: {
        var t = L.pairs.filter(function (p) { return p.group === G.TYPO; })[0];
        if (L.typo === 'จำนวน' || (L.typoHint && L.diff > 0)) return 'ให้คนนับดูอีกครั้ง น่าจะเป็น ' + L.typoHint;
        if (t && L.diff < 0) return 'ให้คนนับดูอีกครั้ง อาจกรอกเป็น ' + t.sku;
        return 'ให้คนนับดูรหัสที่ป้ายอีกครั้ง';
      }
      case G.LEFT: return L.team ? 'ส่ง ' + (teamName[L.team] || L.team) + ' ไปนับ' : 'ยังไม่มีทีม แบ่งทีมให้แถว ' + L.row;
      default: return '';
    }
  }

  /**
   * แถวในสมุดที่น่าจะเป็นต้นเหตุ: แถวล่าสุดของ SKU นี้ที่เข้า-ออกโลนี้ (และโลคู่ถ้ามี)
   * fifo = คำตอบ tx-fifo  ไม่เกิน limit แถว ใหม่สุดก่อน
   */
  function suspects(fifo, L, limit) {
    var f = fifo || {};
    var want = norm(L.long), short = norm(L.sku);
    var si = {};
    (f.skus || []).forEach(function (s, i) { if (norm(s[1]) === want || (short && norm(s[0]) === short)) si[i] = 1; });
    var locs = {};
    [L.loc].concat((L.pairs || []).map(function (p) { return p.loc; })).forEach(function (l) { locs[up(l)] = 1; });
    var out = [];
    (f.rows || []).forEach(function (r) {
      if (!si[r[1]]) return;
      var from = r[4] >= 0 ? up((f.locs || [])[r[4]]) : '', to = r[5] >= 0 ? up((f.locs || [])[r[5]]) : '';
      if (!locs[from] && !locs[to]) return;
      out.push({
        row: r[0], date: r[8] >= 0 && (r[9] & 8) ? (f.days || [])[r[8]] : '',
        type: r[7] === 2 ? 'ขาย' : r[7] === 1 ? 'เบิก' : from ? 'ย้าย' : 'รับ',
        qty: r[6], from: from, to: to, lot: r[2] === null || r[2] === undefined ? '' : String(r[2]), po: (f.pos || [])[r[3]] || '',
      });
    });
    return out.sort(function (a, b) { return b.row - a.row; }).slice(0, limit || 5);
  }

  /**
   * แถวสำหรับแท็บผลสรุปในชีต (หัวตาราง TABS[T_SUM] ใน stocktake-api.gs ไม่รวมรหัสรอบ)
   * [Location, SKU, SKU เต็ม, ชื่อ, LOT, PO, สมุด, Inventory, Audit, รอบ 2, ยอดสุดท้าย, ต่าง, กลุ่ม, เหตุผล, ทีม, คนนับ]
   * ยอดสุดท้ายตอนนี้ = ที่ Inventory นับ (รอบ 2 จะมาแทนในขั้นถัดไป) โลที่ยังไม่นับใช้ยอดในสมุดไปก่อน
   */
  function summaryRows(res) {
    var r = res || {};
    var audit = {};
    (r.audit || []).forEach(function (a) { audit[String(a.id).slice(2)] = a; });   // 'A|' + id ของแถว (PO เทียบเลขหลักแบบเดียวกัน)
    return (r.lines || []).filter(function (L) { return L.sku || L.long; }).map(function (L) {
      var a = audit[L.id];
      var final = L.inv === null ? L.book : L.inv;
      var group = L.group === G.OK && a ? G.AUDIT : L.group;
      var note = a ? (L.note ? L.note + ' · ' : '') + a.note : L.note;
      return [L.loc, L.sku, L.long, L.name, L.lot, L.po, L.book, L.inv === null ? '' : L.inv, L.aud === null ? '' : L.aud,
        '', final, round3(final - L.book), group, note, (r.teamName && r.teamName[L.team]) || L.team, (L.who || []).join(', ')];
    });
  }

  /* ── นับรอบ 2 และปิดรอบ (ขั้นที่ 3) ───────────────────────────────────── */

  /*
   * ค่าตั้งของแผนรอบ 2 (หัวหน้าปรับได้ เก็บในค่าตั้งของรอบ)
   *   groups = กลุ่มปัญหาที่ต้องนับซ้ำ  minQty = ต่างกันกี่ชิ้นขึ้นไปถึงนับซ้ำ (ยังไม่นับ / Audit ไม่สนข้อนี้)
   *   hotPct / hotMin = แถวที่ Audit ตรวจอย่างน้อย hotMin โล แล้วไม่ตรง hotPct% ขึ้นไป → นับซ้ำทั้งแถว
   *   multi = นับซ้ำโลที่มีหลายคนนับในรอบ 1 (ยอดอาจซ้ำ)
   *   add = โลที่หัวหน้าเพิ่มเอง  drop = โลที่หัวหน้าตัดออก  set = {โล: ทีม} หัวหน้าเลือกทีมเอง
   */
  /* hotPct 40 (ผู้ใช้ขอ 2026-12-20 เดิม 30): แถว 2 ใน 6 โล (33%) ไม่ต้องนับทั้งแถว */
  var R2 = { groups: GROUPS.slice(), minQty: 1, hotPct: 40, hotMin: 2, multi: true };
  var R2_ADD = 'หัวหน้าเพิ่ม', R2_PAIR = 'คู่วางผิดโล', R2_ROW = 'ทั้งแถว', R2_MULTI = 'หลายคนนับ';
  /* เรื่องที่ควรนับซ้ำเสมอ ปุ่มตัดทั้งโซนในแผนรอบ 2 เว้นไว้ (หัวหน้าเอาติ๊กออกเองทีละโลได้)
   * ยังไม่นับ = ไม่มียอด · วางผิดโล / คู่ = ต้องยืนยันว่าของชุดเดียวกัน · Inv≠บัญชี = ไม่รู้จะเชื่อยอดไหน · หลายคนนับ = ยอดอาจซ้ำ */
  var R2_MUST = [G.LEFT, G.MOVED, R2_PAIR, G.AUDIT, R2_MULTI, R2_ADD];
  /** โลในแผนรอบ 2 (plan2().locs) ที่ควรนับซ้ำ ไม่ให้ปุ่มตัดทั้งโซนตัด */
  function r2Must(l) { return !!l && (l.tags || []).some(function (t) { return R2_MUST.indexOf(t) !== -1; }); }

  /* ── รอบ 2/3 นับเฉพาะ SKU (ผู้ใช้ขอ 2026-12-20: โล C/D พื้นใหญ่หลาย SKU นับซ้ำทั้งโลช้า) ──────────
   * แผนเก็บรายการ SKU ไว้หน้าเหตุผล "[SKU:A,B] ขาด 5 · ..." (ช่องเหตุผลในชีตเดิม ไม่เพิ่มคอลัมน์)
   * คนนับรอบนั้นนับเฉพาะ SKU ในรายการ ทุก LOT/PO · SKU อื่นในโลใช้ยอดรอบก่อน (carryRows เติมแถวให้ตอนคิด)
   * SKU ในรายการที่ไม่ได้กรอก = 0 (เหมือนนับทั้งโล) · ไม่มีรายการ = นับทั้งโลแบบเดิม
   * นับทั้งโลเสมอ: ยังไม่นับ แถวที่บัญชีผิดบ่อย หลายคนนับ หัวหน้าเพิ่ม กองที่ไม่รู้ SKU หรือรายการยาวเกินช่อง */
  var SKU_V = 11;                                   // สคริปต์รุ่นที่ส่งรายการ SKU ให้มือถือ / ลิงก์ Audit
  var SKU_MAX = 240;                                // ความยาวรายการในช่องเหตุผล (ชีตรับ 300 ตัว) เกินนี้นับทั้งโล
  var SKU_WHOLE = [G.LEFT, R2_ROW, R2_MULTI, R2_ADD];
  var SKU_RE = /^\[SKU:([^\]]*)\]\s*/;
  /** รายการ SKU → ข้อความหน้าเหตุผล · ว่าง = '' */
  function skuTag(list) { return list && list.length ? '[SKU:' + list.join(',') + '] ' : ''; }
  /** รายการ SKU ที่ให้นับจากเหตุผลในแผน · null = นับทั้งโล */
  function skuScope(why) {
    var m = SKU_RE.exec(String(why == null ? '' : why));
    if (!m) return null;
    var l = m[1].split(',').map(function (x) { return x.trim(); }).filter(function (x) { return x; });
    return l.length ? l : null;
  }
  /** เหตุผลที่ไม่มีรายการ SKU (ไว้แสดง) */
  function whyPlain(why) { return String(why == null ? '' : why).replace(SKU_RE, ''); }
  /** {norm(code): code} → รายการเรียง · ยาวเกินช่อง = null (นับทั้งโล) */
  function skuPick(codes) {
    var list = Object.keys(codes || {}).map(function (k) { return codes[k]; }).sort(natCmp);
    return list.length && skuTag(list).length <= SKU_MAX ? list : null;
  }
  /** กอง L (บรรทัดวิเคราะห์ / แถวนับ) อยู่ในชุดรหัส set (norm) ไหม เทียบทั้ง SKU สั้น SKU เต็ม และคีย์ */
  function skuIn(set, L) {
    return [L.sku, L.long, L.k].some(function (c) { var n = norm(c); return !!n && !!set[n]; });
  }

  /**
   * แถวนับที่ระบบเติมให้โลที่นับเฉพาะ SKU: SKU อื่นในโล (ไม่อยู่ในรายการ และคนนับรอบนี้ไม่ได้กรอก) ใช้ยอดรอบก่อน
   * เติมเฉพาะโลที่คนนับรอบนี้นับแล้ว (มีแถวนับ / ว่าง ของ Inventory รอบนี้) ยังไม่นับ = ไม่เติม โลยังค้าง
   *   entries = แถวทั้งหมด (ตัดผลวันแรกของโลขยับแล้ว)  plan = แผนที่บันทึกของรอบนี้ [{loc, why, team}] หรือแถวจากชีต
   *   prevs = ผลวิเคราะห์รอบก่อน เรียงจากล่าสุด [res2, res1] (รอบ 3) / [res1] (รอบ 2) ใช้ตัวแรกที่โลนี้นับแล้ว
   * ทีม / คน / เวลา ของแถวที่เติม = แถวจริงของโลนั้น (ทีมตามแผนก่อน) วิเคราะห์จึงรวมเป็นยอดเดียว ไม่ขึ้นว่าหลายคนนับ
   * @returns แถวใหม่ (entries เดิมไม่ถูกแก้) carry = รอบที่ยกยอดมา
   */
  function carryRows(entries, plan, prevs, pass) {
    var n0 = pass || 2, scope = {}, team = {}, has = false;
    (plan || []).forEach(function (p) {
      var it = planItem(p), l = skuScope(it.why);
      if (!it.loc || !l) return;
      var set = {};
      l.forEach(function (c) { set[norm(c)] = 1; });
      scope[it.loc] = set; team[it.loc] = it.team; has = true;
    });
    if (!has) return [];
    var real = {}, typed = {};
    effective(entries).forEach(function (e) {
      var u = up(e.loc);
      if (!scope[u] || (e.pass || 1) !== n0 || e.kind === 'Audit' || e.carry) return;
      (real[u] = real[u] || []).push(e);
      if (e.type === 'นับ') { var t = typed[u] = typed[u] || {}; [e.sku, e.long].forEach(function (c) { var n = norm(c); if (n) t[n] = 1; }); }
    });
    var out = [];
    Object.keys(real).sort(locCmp).forEach(function (u) {
      var rows = real[u], base = rows.filter(function (e) { return e.team === team[u]; })[0] || rows[0];
      var prev = null;
      (prevs || []).some(function (r) { if (r && (r.done || []).indexOf(u) !== -1) { prev = r; return true; } return false; });
      if (!prev) return;
      (prev.lines || []).forEach(function (L) {
        if (L.loc !== u || !(L.inv > 0) || skuIn(scope[u], L) || skuIn(typed[u] || {}, L)) return;
        var e = {};
        Object.keys(base).forEach(function (k) { e[k] = base[k]; });
        e.uid = 'carry|' + n0 + '|' + L.id; e.ref = ''; e.type = 'นับ'; e.pass = n0; e.kind = 'Inventory';
        e.sku = L.sku; e.long = L.long; e.lot = L.lot; e.po = L.po; e.qty = L.inv; e.carry = (prev.pass || n0 - 1);
        out.push(e);
      });
    });
    return out;
  }

  function numOr(v, d, lo, hi) {
    var n = typeof v === 'number' ? v : (v === '' || v === null || v === undefined ? NaN : Number(v));
    if (!isFinite(n)) return d;
    return Math.max(lo, Math.min(hi, n));
  }

  function r2Opts(x) {
    var o = x || {};
    var set = {};
    if (o.set && typeof o.set === 'object') Object.keys(o.set).forEach(function (l) { if (o.set[l]) set[up(l)] = up(o.set[l]); });
    return {
      groups: Array.isArray(o.groups) ? o.groups.map(function (g) { return OLD_G[g] || g; }).filter(function (g, i, a) { return GROUPS.indexOf(g) !== -1 && a.indexOf(g) === i; }) : R2.groups.slice(),
      minQty: numOr(o.minQty, R2.minQty, 0, 1e9),
      hotPct: numOr(o.hotPct, R2.hotPct, 0, 100),
      hotMin: numOr(o.hotMin, R2.hotMin, 1, 1e6),
      multi: o.multi !== false,
      add: (o.add || []).map(up).filter(function (l) { return l; }),
      drop: (o.drop || []).map(up).filter(function (l) { return l; }),
      set: set,
      bySku: o.bySku !== false,
      day1: (Array.isArray(o.day1) ? o.day1 : []).map(up).filter(function (z, i, a) { return z && a.indexOf(z) === i; }),
      cut: (Array.isArray(o.cut) ? o.cut : []).map(cutKey).filter(function (k, i, a) { return k && a.indexOf(k) === i; }),
    };
  }

  /* ── ตัด SKU ออกจากแผนรอบ 2 (ผู้ใช้ขอ 2026-12-20: SKU ที่มั่นใจแล้วไม่ต้องนับซ้ำ) ──────────
   * opts.cut = ['SKU' (ไม่นับทุกโล), 'LOC|SKU' (ไม่นับเฉพาะโลนั้น)]
   * กองของ SKU ที่ตัดไม่เอามาคิดแผน: โลที่เหลือแต่ SKU ที่ตัด = ไม่ต้องนับซ้ำ · โลนับเฉพาะ SKU = รายการสั้นลง
   * SKU ที่ตัดใช้ยอดรอบ 1 (carryRows เติมให้เหมือน SKU ที่ไม่อยู่ในรายการ)
   * ไม่สนเรื่องที่ต้องนับทั้งโล (ยังไม่นับ ทั้งแถว หลายคนนับ หัวหน้าเพิ่ม) โลพวกนั้นคนนับนับทุก SKU อยู่แล้ว */
  function cutKey(v) {
    var s = String(v == null ? '' : v).trim(), i = s.indexOf('|');
    if (i < 0) return up(s);
    var loc = up(s.slice(0, i)), sku = up(s.slice(i + 1));
    return loc && sku ? loc + '|' + sku : '';
  }

  /**
   * แผนนับรอบ 2 จากผลวิเคราะห์รอบ 1
   * res = analyze() ของรอบ 1  in = { teams (ทุกรอบ), locs = โลที่นับรอบนี้ [{loc, group}], opts, scope }
   *   scope = โลของวันนี้ (นับ 2 วัน: วันที่ 2 ทำแผนเฉพาะโลวันที่ 2 + โลวันแรกที่ขยับ) ไม่ใส่ = ทุกโล · โลที่หัวหน้าเพิ่มไม่สน scope
   *
   * เลือกโล: กองที่อยู่ในกลุ่มที่เลือกและต่าง ≥ minQty · โลคู่ของวางผิดโล · Inv≠Audit
   *          · แถวที่ Audit เจอผิดบ่อย (นับทั้งแถว) · โลที่หัวหน้าเพิ่ม
   * แบ่งทีม: ทีละแถวตามทางเดิน ให้ทีม Inventory ที่ไม่ใช่ทีมที่นับรอบ 1 และงานน้อยสุดตอนนั้น
   *          มีทีมเดียว = ทีมเดิม แต่คนที่นับโลนั้นในรอบ 1 ห้ามนับซ้ำ (forbid ใช้ทุกกรณีอยู่แล้ว)
   * @returns {{opts, locs, teams, hot, warn, counts}}
   *   locs = [{loc, row, zone, why, tags, r1team, forbid, team, auto, drop}] ทุกโลที่เข้าเกณฑ์ (รวมที่ตัดออก)
   *   teams = ทีมของรอบ 2 (pass 2) zones = รายการโล
   */
  function plan2(res, input) {
    var o = input || {};
    var opt = r2Opts(o.opts);
    var r = res || {};
    var want = {}, drop = {};
    opt.groups.forEach(function (g) { want[g] = 1; });
    opt.drop.forEach(function (l) { drop[l] = 1; });
    var scope = null;
    if (o.scope) { scope = {}; o.scope.forEach(function (l) { scope[up(l)] = 1; }); }

    var inv = teamsOf(o.teams, 1).filter(function (t) { return t.kind !== 'Audit'; });
    var owner = {}, invById = {};
    inv.forEach(function (t) { invById[t.id] = t; (t.zones || []).forEach(function (z) { owner[up(z)] = t.id; }); });
    var gOf = grouper(o.locs), lift = liftTeams(o.teams), canDo = liftCheck(lift);

    /* ทีมกับคนที่นับแต่ละโลในรอบ 1 */
    var r1 = {};
    (r.lines || []).concat(r.audit || []).forEach(function (L) {
      var x = r1[L.loc] = r1[L.loc] || { team: '', who: {} };
      if (L.team && (!x.team || L.inv !== null)) x.team = L.team;
      if (L.inv !== null && L.inv !== undefined) (L.who || []).forEach(function (w) { if (w && w !== '?') x.who[w] = 1; });
    });

    var meta = {}, order = [];
    function at(loc) {
      var u = up(loc);
      if (!meta[u]) {
        var p = parseLoc(u);
        meta[u] = { loc: u, row: gOf(u), zone: p.zone, by: {}, tags: [], codes: {}, cut: {}, noSku: false };
        order.push(u);
      }
      return meta[u];
    }
    /* SKU ที่หัวหน้าตัดออก (ทุกโล / เฉพาะโล) */
    var cutAll = {}, cutLoc = {};
    opt.cut.forEach(function (k) {
      var i = k.indexOf('|');
      if (i < 0) cutAll[norm(k)] = 1; else cutLoc[k.slice(0, i) + '|' + norm(k.slice(i + 1))] = 1;
    });
    function cutOf(loc, L) {
      var u = up(loc);
      return [L.sku, L.long].some(function (c) { var n = norm(c); return !!n && !!(cutAll[n] || cutLoc[u + '|' + n]); });
    }
    /* จำว่าโลนี้ตัด SKU ไหนไป (แสดง / กดเอากลับ) · โลนอกวันนี้ไม่เก็บ */
    function cutMark(loc, L) {
      if (scope && !scope[up(loc)]) return;
      var c = String(L.sku || L.long || '').trim();
      if (c) at(loc).cut[norm(c)] = c;
    }
    /* กลุ่มปัญหาเก็บขาดกับเกินแยกกัน แล้วแสดงข้างที่มากกว่า: LOT/PO ผิด 6 ชิ้น ไม่ใช่ 12 (ขาด 6 + เกิน 6) */
    function add(loc, tag, val) {
      if (scope && !scope[up(loc)] && tag !== R2_ADD) return;
      var m = at(loc);
      if (!(tag in m.by)) { m.tags.push(tag); m.by[tag] = tag === R2_PAIR ? [] : typeof val === 'number' ? { neg: 0, pos: 0 } : ''; }
      if (tag === R2_PAIR) { if (m.by[tag].indexOf(val) === -1) m.by[tag].push(val); }
      else if (typeof val === 'number') { var b = m.by[tag]; if (val < 0) b.neg = round3(b.neg - val); else b.pos = round3(b.pos + val); }
      else if (val) m.by[tag] = val;
    }
    /* SKU ของกองที่มีปัญหา (นับเฉพาะ SKU) · โลที่ไม่ได้เข้าแผน (นอกวันนี้) ไม่เก็บ */
    function code(loc, L) {
      var m = meta[up(loc)];
      if (!m) return;
      var c = String(L.sku || L.long || '').trim();
      if (c) m.codes[norm(c)] = c; else m.noSku = true;
    }

    (r.lines || []).forEach(function (L) {
      if (!want[L.group]) return;
      /* ชื่อโลที่ไม่มีจริง ส่งคนไปนับไม่ได้ ยอดสุดท้ายเป็น 0 เอง (finalLines) */
      if (L.group === G.LEFT) { if (isRealLoc(L.loc)) add(L.loc, G.LEFT, ''); return; }
      if (!L.diff || !(Math.abs(L.diff) >= opt.minQty)) return;
      if (cutOf(L.loc, L)) cutMark(L.loc, L);
      else { add(L.loc, L.group, L.diff); code(L.loc, L); }
      if (L.group === G.MOVED) {
        L.pairs.forEach(function (p) {
          if (p.group !== G.MOVED) return;
          if (cutOf(p.loc, L)) cutMark(p.loc, L);
          else { add(p.loc, R2_PAIR, L.loc); code(p.loc, L); }
        });
      }
    });
    if (want[G.AUDIT]) {
      (r.audit || []).forEach(function (A) {
        if (!A.diff || !(Math.abs(A.diff) >= opt.minQty)) return;
        if (cutOf(A.loc, A)) cutMark(A.loc, A);
        else { add(A.loc, G.AUDIT, Math.abs(A.diff)); code(A.loc, A); }
      });
    }
    var hot = [];
    var ar = r.auditRows || {};
    Object.keys(ar).forEach(function (row) {
      var s = ar[row];
      var pct = s.checked ? Math.round(s.bad * 100 / s.checked) : 0;
      var on = opt.hotPct > 0 && s.checked >= opt.hotMin && s.bad > 0 && pct >= opt.hotPct;
      hot.push({ row: row, checked: s.checked, bad: s.bad, pct: pct, on: on });
      if (!on) return;
      (o.locs || []).forEach(function (l) {
        if (up(l.group || gOf(l.loc)) === up(row)) add(l.loc, R2_ROW, 'บัญชีไม่ตรง ' + s.bad + '/' + s.checked + ' โล');
      });
    });
    hot.sort(function (a, b) { return b.pct - a.pct || b.bad - a.bad || groupCmp(a.row, b.row); });
    /* Inventory หลายคนนับโลเดียวกัน (Audit ไม่ได้มีผลกับยอดสุดท้าย ไม่ต้องนับซ้ำ) */
    if (opt.multi) {
      (r.multi || []).forEach(function (m) { if (m.kind !== 'Audit') add(m.loc, R2_MULTI, m.who.join(', ')); });
    }
    opt.add.forEach(function (l) { add(l, R2_ADD, ''); });

    /* แบ่งทีม ทีละแถวตามทางเดิน · แถวชั้นบนให้เฉพาะทีมรถยก */
    var load = {};
    inv.forEach(function (t) { load[t.id] = 0; });
    function lightest(not, hiRow) {
      var best = null;
      inv.forEach(function (t) {
        if (t.id === not || !canDo(t.id, hiRow)) return;
        if (!best || load[t.id] < load[best.id]) best = t;
      });
      return best;
    }
    order.sort(locCmp);
    order.forEach(function (u) {
      var m = meta[u];
      m.r1team = (r1[u] && r1[u].team) || owner[up(m.row)] || owner[u] || '';
      m.forbid = Object.keys((r1[u] && r1[u].who) || {}).sort(natCmp);
      /* เหลือแต่ SKU ที่ตัดออก = ไม่ต้องนับซ้ำ (เอากลับด้วยการกด SKU ไม่ใช่ติ๊กโล) */
      m.allCut = !m.tags.length;
      m.drop = !!drop[u] || m.allCut;
    });
    var rows = [], byRow = {};
    order.forEach(function (u) {
      var m = meta[u];
      if (m.drop) return;
      if (!byRow[m.row]) { byRow[m.row] = []; rows.push(m.row); }
      byRow[m.row].push(m);
    });
    rows.forEach(function (row) {
      var list = byRow[row], hiRow = isHiGroup(row);
      var cnt = {}, top = '', topN = 0;
      list.forEach(function (m) {
        cnt[m.r1team] = (cnt[m.r1team] || 0) + 1;
        if (cnt[m.r1team] > topN) { top = m.r1team; topN = cnt[m.r1team]; }
      });
      var pick = lightest(top, hiRow) || lightest('', hiRow);
      list.forEach(function (m) {
        var t = pick && pick.id !== m.r1team ? pick : (lightest(m.r1team, hiRow) || pick);
        m.auto = t ? t.id : '';
        m.team = opt.set[m.loc] && invById[opt.set[m.loc]] ? opt.set[m.loc] : m.auto;
        if (m.team) load[m.team]++;
      });
    });

    var warn = [];
    if (!inv.length) warn.push('ยังไม่มีทีม Inventory ของรอบ 1');
    else if (inv.length === 1) warn.push('มีทีม Inventory ทีมเดียว ใช้ทีมเดิมนับซ้ำ แต่คนที่นับโลนั้นในรอบ 1 นับซ้ำไม่ได้');
    liftWarn(warn, order.map(function (u) { return meta[u]; }), lift, invById, 'ในรอบ 1');
    var locs = order.map(function (u) {
      var m = meta[u];
      var t = invById[m.team];
      if (!m.drop && t && t.members && t.members.length && t.members.every(function (w) { return m.forbid.indexOf(w) !== -1; })) {
        warn.push(u + ': ทุกคนใน ' + (t.name || t.id) + ' นับโลนี้ในรอบ 1 แล้ว เลือกทีมอื่น');
      }
      if (!m.drop && t && !canDo(t.id, isHiGroup(m.row))) warn.push(u + ': อยู่ชั้นบน แต่ ' + (t.name || t.id) + ' ไม่ใช่ทีมรถยก');
      var skuOk = !m.noSku && !m.tags.some(function (t) { return SKU_WHOLE.indexOf(t) !== -1; });
      var codesOf = function (o) { return Object.keys(o).map(function (k) { return o[k]; }).sort(natCmp); };
      return {
        loc: u, row: m.row, zone: m.zone, why: m.allCut ? 'ตัด SKU ออกหมด ใช้ยอดรอบ 1' : whyText(m), tags: m.tags.slice(), r1team: m.r1team, forbid: m.forbid,
        team: m.drop ? '' : m.team || '', auto: m.drop ? '' : m.auto || '', drop: m.drop,
        skus: opt.bySku && skuOk && !m.allCut ? skuPick(m.codes) : null,
        /* codes = SKU ที่ไม่ตรงที่ยังนับ · cut = SKU ที่ตัดออกที่โลนี้ · skuOk = นับเฉพาะ SKU ได้ (ไม่ติดเรื่องที่ต้องนับทั้งโล) */
        codes: codesOf(m.codes), cut: codesOf(m.cut), skuOk: skuOk, allCut: m.allCut,
      };
    });
    var teams = inv.map(function (t) {
      var z = locs.filter(function (l) { return !l.drop && l.team === t.id; }).map(function (l) { return l.loc; });
      return { pass: 2, id: t.id, kind: 'Inventory', name: t.name, members: (t.members || []).slice(), zones: z, locs: z.length };
    });
    var counts = { all: locs.length, picked: 0, dropped: 0, tags: {} };
    locs.forEach(function (l) {
      if (l.drop) { counts.dropped++; return; }
      counts.picked++;
      l.tags.forEach(function (g) { counts.tags[g] = (counts.tags[g] || 0) + 1; });
    });
    return { opts: opt, locs: locs, teams: teams, hot: hot, warn: warn, counts: counts };
  }

  /** ทีมนี้นับแถวนี้ได้ไหม: แถวชั้นบนต้องเป็นทีมรถยก · ไม่ได้แยกชั้นบน (ไม่มีทีมรถยก) = ทุกทีมนับได้ */
  function liftCheck(lift) {
    var any = Object.keys(lift || {}).length > 0;
    return function (id, hiRow) { return !hiRow || !any || !!lift[id]; };
  }

  /** เตือนตอนโลชั้นบนต้องนับซ้ำ แต่มีทีมรถยกทีมเดียว (ใช้ทีมเดิม คนเดิมห้ามนับ) */
  function liftWarn(warn, metas, lift, byId, when) {
    var ids = Object.keys(lift || {});
    if (ids.length !== 1 || !metas.some(function (m) { return !m.drop && isHiGroup(m.row); })) return;
    var t = byId[ids[0]] || {};
    warn.push('ชั้นบนมีทีมรถยกทีมเดียว (' + (t.name || ids[0]) + ') ใช้ทีมเดิมนับซ้ำ แต่คนที่นับโลนั้น' + when + ' นับซ้ำไม่ได้');
  }

  /* วางผิดโลที่มีโลคู่ด้วยรวมเป็นข้อความเดียว: "วางผิดโล 5 คู่ A-01-01" */
  function whyText(m) {
    var pair = m.by[R2_PAIR], moved = G.MOVED in m.by;
    return m.tags.filter(function (g) { return !(g === R2_PAIR && moved); }).map(function (g) {
      var v = m.by[g];
      if (g === G.MOVED && pair) return G.MOVED + ' ' + f3(Math.max(v.neg, v.pos)) + ' คู่ ' + pair.join(', ');
      if (g === R2_PAIR) return R2_PAIR + ' ' + v.join(', ');
      if (g === R2_ROW) return R2_ROW + ' ' + m.row + ' (' + v + ')';
      if (g === R2_MULTI) return R2_MULTI + ' (' + v + ')';
      if (g === R2_ADD || g === G.LEFT || !v || typeof v !== 'object') return g;
      return g + ' ' + f3(Math.max(v.neg, v.pos));
    }).join(' · ');
  }

  /** แถวสำหรับ st-plan: [Location, แถว, เหตุผล, ทีม, [ห้ามคนนับ], ทีมรอบ 1, โซน] เฉพาะโลที่ไม่ได้ตัดออก */
  function planRows(plan) {
    return ((plan && plan.locs) || []).filter(function (l) { return !l.drop && l.team; })
      .map(function (l) { return [l.loc, l.row, skuTag(l.skus) + l.why, l.team, l.forbid, l.r1team, l.zone]; });
  }

  /**
   * ความคืบหน้ารอบ 2 จากแผนที่บันทึกแล้ว planLocs = [{loc, team}]
   * นับแล้ว = มีแถวนับ/ว่างของ Inventory ในรอบนับ 2 ที่โลนั้น
   */
  function progress2(planLocs, entries) { return progressN(planLocs, entries, 2); }

  /** ความคืบหน้าของรอบนับ pass (2 หรือ 3) จากแผนที่บันทึกแล้ว แบบเดียวกับ progress2 */
  function progressN(planLocs, entries, pass) {
    var n0 = pass || 2;
    var eff = effective(entries).filter(function (e) { return e.pass === n0 && e.kind !== 'Audit'; });
    var done = {}, who = {};
    eff.forEach(function (e) { var u = up(e.loc); done[u] = 1; (who[u] = who[u] || {})[e.who || '?'] = 1; });
    var teams = {}, tlist = [], left = [], known = {}, n = 0;
    (planLocs || []).forEach(function (p) {
      var u = up(p.loc);
      known[u] = 1;
      var t = teams[p.team];
      if (!t) { t = teams[p.team] = { id: p.team, n: 0, done: 0 }; tlist.push(t); }
      t.n++;
      if (done[u]) { t.done++; n++; } else left.push(u);
    });
    tlist.forEach(function (t) { t.pct = t.n ? Math.round(t.done * 100 / t.n) : 0; });
    var total = (planLocs || []).length;
    return {
      total: total, done: n, pct: total ? Math.round(n * 100 / total) : 0, teams: tlist, left: left, isDone: done,
      who: who, extra: Object.keys(done).filter(function (u) { return !known[u]; }).sort(locCmp),
    };
  }

  /* ── นับรอบ 3 (ผู้ใช้สั่ง 2026-12-03) ─────────────────────────────────── */

  /*
   * รอบ 3 = โลในแผนรอบ 2 ที่รอบ 1 กับรอบ 2 นับได้ไม่เท่ากัน
   *   รอบ 1 = รอบ 2 แต่ไม่ตรงสมุด = ต่างจริง ไปเช็คสมุด ไม่ต้องนับซ้ำ
   *   คนที่นับโลนั้นในรอบ 1 หรือรอบ 2 ห้ามนับรอบ 3
   * นับ 2 วัน: แต่ละวันมีรอบ 2/3 ของตัวเอง (วันแรกเคลียร์โลวันแรกให้จบ วันที่ 2 ทำเฉพาะโลวันที่ 2)
   * ค่าตั้ง: groups = เหตุผลที่ต้องนับรอบ 3 · add / drop / set แบบเดียวกับรอบ 2
   */
  var R3_DIFF = 'รอบ 1 ≠ รอบ 2', R3_LEFT = 'รอบ 2 ยังไม่นับ';
  var R3 = { groups: [R3_DIFF, R3_LEFT] };
  /* สคริปต์รุ่นที่รับรอบ 3 / ปิดรับรอบ 1 วันแรก (ไม่เพิ่ม API_V หน้าเว็บบอกให้ Deploy ตอนกด) */
  var R3_V = 9;
  /* สคริปต์รุ่นที่มีประวัติหัวหน้า (st-hlog) และเก็บยอดที่หัวหน้าแก้ในชีต (st-edit) ไม่เพิ่ม API_V */
  var HLOG_V = 10;

  function r3Opts(x) {
    var o = x || {};
    var set = {};
    if (o.set && typeof o.set === 'object') Object.keys(o.set).forEach(function (l) { if (o.set[l]) set[up(l)] = up(o.set[l]); });
    return {
      groups: Array.isArray(o.groups) ? o.groups.filter(function (g, i, a) { return R3.groups.indexOf(g) !== -1 && a.indexOf(g) === i; }) : R3.groups.slice(),
      add: (o.add || []).map(up).filter(function (l) { return l; }),
      drop: (o.drop || []).map(up).filter(function (l) { return l; }),
      set: set,
      bySku: o.bySku !== false,
    };
  }

  /** แถวแผนที่บันทึกแล้ว ([loc, แถว, เหตุผล, ทีม, [ห้ามคนนับ], ทีมรอบ 1] จาก st-head) หรือ {loc, ...} → {loc, row, why, team, forbid, r1team} */
  function planItem(p) {
    if (Array.isArray(p)) {
      return { loc: up(p[0]), row: p[1] || '', why: p[2] || '', team: p[3] || '',
        forbid: Array.isArray(p[4]) ? p[4].slice() : String(p[4] || '').split(/\s*,\s*/).filter(function (w) { return w; }), r1team: p[5] || '' };
    }
    var o = p || {};
    return { loc: up(o.loc), row: o.row || '', why: o.why || '', team: o.team || '', forbid: (o.forbid || []).slice(), r1team: o.r1team || '' };
  }

  /** รอบนับที่เปิดล่าสุด (สคริปต์รุ่น 9 เก็บ settings.cur · รอบเก่า = pass) */
  function curPass(r) { var x = r || {}; return +(x.settings && x.settings.cur) || +x.cur || +x.pass || 0; }
  /** รอบสูงสุดที่เปิดในวันนี้ (วันที่ 2 เริ่มที่ 1 ใหม่) */
  function topPass(r) { var x = r || {}; return +(x.settings && x.settings.top) || +x.pass || 0; }

  /**
   * แผนนับรอบ 3 จากผลรอบ 1 กับรอบ 2
   * res1 = analyze รอบ 1 · res2 = analyze รอบ 2 (only = โลในแผนรอบ 2)
   * in = { teams (ทุกรอบ), plan2 = แผนรอบ 2 ที่บันทึกแล้ว, scope = โลของวันนี้ (ไม่ใส่ = ทุกโล), opts, locs = รายการโล [{loc, group}] (หาแถวของโลที่หัวหน้าเพิ่ม) }
   * เลือกโล: โลในแผนรอบ 2 ที่รอบ 1 กับรอบ 2 ได้ไม่เท่ากันอย่างน้อยหนึ่งกอง · โลในแผนรอบ 2 ที่ยังไม่ได้นับ · หัวหน้าเพิ่ม
   * ห้ามนับ: ทุกคนที่นับโลนั้นในรอบ 1 หรือรอบ 2
   * ทีม: ทีละแถวตามทางเดิน ให้ทีม Inventory ที่ไม่ใช่ทีมรอบ 1 และรอบ 2 ของโลนั้น งานน้อยสุด (ทีมไม่พอ = ใช้ทีมเดิม แต่คนเดิมห้ามนับ)
   * @returns แบบเดียวกับ plan2 (planRows ใช้ได้) · locs มี r2team เพิ่ม · teams = pass 3
   */
  function plan3(res1, res2, input) {
    var o = input || {};
    var opt = r3Opts(o.opts);
    var want = {}, drop = {};
    opt.groups.forEach(function (g) { want[g] = 1; });
    opt.drop.forEach(function (l) { drop[l] = 1; });
    var scope = null;
    if (o.scope) { scope = {}; o.scope.forEach(function (l) { scope[up(l)] = 1; }); }
    var inv = teamsOf(o.teams, 1).filter(function (t) { return t.kind !== 'Audit'; });
    var invById = {};
    inv.forEach(function (t) { invById[t.id] = t; });
    var gOf = grouper(o.locs), lift = liftTeams(o.teams), canDo = liftCheck(lift);

    var p2 = {};
    (o.plan2 || []).forEach(function (p) { var it = planItem(p); if (it.loc) p2[it.loc] = it; });
    var done1 = {}, done2 = {};
    ((res1 && res1.done) || []).forEach(function (u) { done1[u] = 1; });
    ((res2 && res2.done) || []).forEach(function (u) { if (p2[u]) done2[u] = 1; });

    /* ยอดรายกองของรอบ 1 (a) กับรอบ 2 (b) · คนที่นับ · ทีมรอบ 2 */
    var piles = {}, who = {}, team2 = {};
    function pile(L) { var x = piles[L.loc] = piles[L.loc] || {}; return x[L.id] = x[L.id] || { a: null, b: null, code: String(L.sku || L.long || '').trim() }; }
    function people(L) {
      if (L.inv === null || L.inv === undefined) return;
      (L.who || []).forEach(function (w) { if (w && w !== '?') (who[L.loc] = who[L.loc] || {})[w] = 1; });
    }
    ((res1 && res1.lines) || []).forEach(function (L) {
      if (!p2[L.loc]) return;
      if (L.sku || L.long) pile(L).a = L.inv;
      people(L);
    });
    ((res2 && res2.lines) || []).forEach(function (L) {
      if (!done2[L.loc]) return;
      if (L.sku || L.long) pile(L).b = L.inv;
      if (L.team && L.inv !== null && L.inv !== undefined && !team2[L.loc]) team2[L.loc] = L.team;
      people(L);
    });

    var meta = {}, order = [];
    function add(u, tag, txt) {
      var it = p2[u] || {};
      if (!meta[u]) {
        var pl = parseLoc(u);
        meta[u] = { loc: u, row: it.row || gOf(u), zone: pl.zone, tags: [], why: [] };
        order.push(u);
      }
      var m = meta[u];
      if (m.tags.indexOf(tag) === -1) { m.tags.push(tag); m.why.push(txt || tag); }
    }
    /* นับเฉพาะ SKU: ต่าง = SKU ของกองที่รอบ 1 ≠ รอบ 2 · รอบ 2 ยังไม่นับ = รายการเดิมของรอบ 2 (ไม่มี = ทั้งโล) */
    var codes = {};
    Object.keys(p2).forEach(function (u) {
      if (scope && !scope[u]) return;
      if (!done2[u]) {
        if (!want[R3_LEFT]) return;
        add(u, R3_LEFT);
        var l2 = skuScope(p2[u].why);
        codes[u] = l2 ? l2.reduce(function (m, c) { m[norm(c)] = c; return m; }, {}) : null;
        return;
      }
      if (!done1[u] || !want[R3_DIFF]) return;
      var n = 0, q = 0, x = piles[u] || {}, c = {};
      Object.keys(x).forEach(function (id) {
        var a = x[id].a === null || x[id].a === undefined ? 0 : x[id].a;
        var b = x[id].b === null || x[id].b === undefined ? 0 : x[id].b;
        if (round3(a) !== round3(b)) {
          n++; q = round3(q + Math.abs(b - a));
          if (c && x[id].code) c[norm(x[id].code)] = x[id].code; else c = null;
        }
      });
      if (n) { add(u, R3_DIFF, R3_DIFF + ' ' + n + ' กอง ต่าง ' + f3(q)); codes[u] = c; }
    });
    opt.add.forEach(function (u) { add(u, R2_ADD); });

    var load = {};
    inv.forEach(function (t) { load[t.id] = 0; });
    function lightest(not, hiRow) {
      var best = null;
      inv.forEach(function (t) {
        if (not.indexOf(t.id) !== -1 || !canDo(t.id, hiRow)) return;
        if (!best || load[t.id] < load[best.id]) best = t;
      });
      return best;
    }
    order.sort(locCmp);
    order.forEach(function (u) {
      var m = meta[u], it = p2[u] || {};
      m.r1team = it.r1team || '';
      m.r2team = team2[u] || it.team || '';
      var f = {};
      (it.forbid || []).forEach(function (w) { if (w) f[w] = 1; });
      Object.keys(who[u] || {}).forEach(function (w) { f[w] = 1; });
      m.forbid = Object.keys(f).sort(natCmp);
      m.drop = !!drop[u];
    });
    var rows = [], byRow = {};
    order.forEach(function (u) {
      var m = meta[u];
      if (m.drop) return;
      if (!byRow[m.row]) { byRow[m.row] = []; rows.push(m.row); }
      byRow[m.row].push(m);
    });
    rows.forEach(function (row) {
      var used = [], hiRow = isHiGroup(row);
      byRow[row].forEach(function (m) { [m.r1team, m.r2team].forEach(function (t) { if (t && used.indexOf(t) === -1) used.push(t); }); });
      var pick = lightest(used, hiRow);
      byRow[row].forEach(function (m) {
        var t = pick && pick.id !== m.r1team && pick.id !== m.r2team ? pick
          : lightest([m.r1team, m.r2team], hiRow) || lightest([m.r2team], hiRow) || lightest([], hiRow);
        m.auto = t ? t.id : '';
        m.team = opt.set[m.loc] && invById[opt.set[m.loc]] ? opt.set[m.loc] : m.auto;
        if (m.team) load[m.team]++;
      });
    });

    var warn = [];
    if (!inv.length) warn.push('ยังไม่มีทีม Inventory ของรอบ 1');
    else if (inv.length < 3) warn.push('มีทีม Inventory ' + inv.length + ' ทีม บางโลใช้ทีมที่เคยนับ แต่คนที่นับโลนั้นในรอบ 1 หรือ 2 นับไม่ได้');
    liftWarn(warn, order.map(function (u) { return meta[u]; }), lift, invById, 'ในรอบ 1 หรือ 2');
    var locs = order.map(function (u) {
      var m = meta[u];
      var t = invById[m.team];
      if (!m.drop && t && t.members && t.members.length && t.members.every(function (w) { return m.forbid.indexOf(w) !== -1; })) {
        warn.push(u + ': ทุกคนใน ' + (t.name || t.id) + ' เคยนับโลนี้แล้ว เลือกทีมอื่น');
      }
      if (!m.drop && t && !canDo(t.id, isHiGroup(m.row))) warn.push(u + ': อยู่ชั้นบน แต่ ' + (t.name || t.id) + ' ไม่ใช่ทีมรถยก');
      return {
        loc: u, row: m.row, zone: m.zone, why: m.why.join(' · '), tags: m.tags.slice(), r1team: m.r1team, r2team: m.r2team, forbid: m.forbid,
        team: m.drop ? '' : m.team || '', auto: m.drop ? '' : m.auto || '', drop: m.drop,
        skus: opt.bySku && codes[u] && m.tags.indexOf(R2_ADD) === -1 ? skuPick(codes[u]) : null,
      };
    });
    var teams = inv.map(function (t) {
      var z = locs.filter(function (l) { return !l.drop && l.team === t.id; }).map(function (l) { return l.loc; });
      return { pass: 3, id: t.id, kind: 'Inventory', name: t.name, members: (t.members || []).slice(), zones: z, locs: z.length };
    });
    var counts = { all: locs.length, picked: 0, dropped: 0, tags: {} };
    locs.forEach(function (l) {
      if (l.drop) { counts.dropped++; return; }
      counts.picked++;
      l.tags.forEach(function (g) { counts.tags[g] = (counts.tags[g] || 0) + 1; });
    });
    return { opts: opt, locs: locs, teams: teams, hot: [], warn: warn, counts: counts };
  }

  /* GHOST = ชื่อโลที่ไม่มีจริง (พิมพ์ผิดในสมุด) ไม่มีใครนับ → 0  SKIP = แถวที่ตั้งไม่นับรอบนี้ → ยกยอดสมุด */
  var SRC = { R3: 'รอบ 3', R2: 'รอบ 2', R1: 'รอบ 1', BOOK: 'สมุด', EDIT: 'หัวหน้าแก้', GHOST: 'โลไม่มีจริง', SKIP: 'ตั้งไว้ไม่นับ' };
  /* NONE = โลจริงที่มีของในสมุดแต่ไม่มีใครนับ ห้ามปิดรอบจนกว่าจะนับ หรือหัวหน้าใส่ยอดเอง (HAND) */
  var FLAG = { NONE: 'ไม่ได้นับ', WAIT: 'ค้างรอบ 2', WAIT3: 'ค้างรอบ 3', ODD: 'สามค่าไม่ตรง', HAND: 'หัวหน้าใส่ยอดเอง' };

  /**
   * ยอดสุดท้ายราย Location × SKU × LOT × PO
   *   โลที่นับรอบ 2 แล้ว → ใช้รอบ 2 ทั้งโล (กองที่รอบ 2 ไม่เจอ = 0)
   *   ไม่ได้นับรอบ 2 → ใช้รอบ 1 (ถ้าอยู่ในแผนรอบ 2 ขึ้นว่าค้างรอบ 2)
   *   ไม่มีใครนับเลย → ใช้ยอดในสมุด ขึ้นว่าไม่ได้นับ (closeCheck ห้ามปิดรอบ ต้องนับรอบ 2 หรือหัวหน้าใส่ยอดเอง)
   *   ชื่อโลที่ไม่มีจริง ไม่มีใครนับ → 0 (ของจริงอยู่โลอื่น หมายเหตุบอกโลที่นับเกิน SKU เดียวกัน)
   *   แถวที่ตั้งไม่นับ (res1.skipped) → ยกยอดสมุด ติดป้ายตั้งไว้ไม่นับ
   *   หัวหน้าแก้ตัวเลข (edits = {id: จำนวน}) ทับทุกอย่าง แถวไม่ได้นับ ใส่เท่ายอดสมุดก็นับว่ายืนยันเอง
   * res1 = analyze รอบ 1  res2 = analyze รอบ 2 (only = โลในแผน)  planLocs = [{loc}] หรือ ['loc'] หรือแถวแผน
   * รอบ 3 (ถ้ามี): res3 = analyze รอบ 3 (only = โลในแผนรอบ 3)  plan3Locs = แผนรอบ 3
   *   โลที่นับรอบ 3 แล้ว → ใช้รอบ 3 ทั้งโล · อยู่ในแผนรอบ 3 แต่ยังไม่นับ → ใช้รอบ 2 ขึ้นว่าค้างรอบ 3
   */
  function finalLines(res1, res2, planLocs, edits, res3, plan3Locs) {
    var plan = {}, plan3 = {};
    function locOf(l) { return up(typeof l === 'string' ? l : Array.isArray(l) ? l[0] : l && l.loc); }
    (planLocs || []).forEach(function (l) { plan[locOf(l)] = 1; });
    (plan3Locs || []).forEach(function (l) { plan3[locOf(l)] = 1; });
    var ed = edits || {};
    var done1 = {}, done2 = {}, done3 = {};
    ((res1 && res1.done) || []).forEach(function (u) { done1[u] = 1; });
    ((res2 && res2.done) || []).forEach(function (u) { if (plan[u]) done2[u] = 1; });
    ((res3 && res3.done) || []).forEach(function (u) { if (plan3[u]) done3[u] = 1; });
    var by = {}, order = [];
    function slot(L) {
      if (!by[L.id]) { by[L.id] = { L1: null, L2: null, L3: null }; order.push(L.id); }
      return by[L.id];
    }
    ((res1 && res1.lines) || []).forEach(function (L) { if (L.sku || L.long) slot(L).L1 = L; });
    ((res2 && res2.lines) || []).forEach(function (L) { if ((L.sku || L.long) && done2[L.loc]) slot(L).L2 = L; });
    ((res3 && res3.lines) || []).forEach(function (L) { if ((L.sku || L.long) && done3[L.loc]) slot(L).L3 = L; });

    var out = order.map(function (id) {
      var s = by[id], L = s.L3 || s.L2 || s.L1, loc = L.loc;
      var any = s.L1 || s.L2 || s.L3, book = any.book;
      var r1 = s.L1 && s.L1.inv !== null ? s.L1.inv : (done1[loc] ? 0 : null);
      var r2 = done2[loc] ? (s.L2 && s.L2.inv !== null ? s.L2.inv : 0) : null;
      var r3 = done3[loc] ? (s.L3 && s.L3.inv !== null ? s.L3.inv : 0) : null;
      var src, auto, flag = '';
      if (r3 !== null) {
        auto = r3; src = SRC.R3;
        if (r3 !== book && (r1 === null || r3 !== r1) && (r2 === null || r3 !== r2)) flag = FLAG.ODD;
      }
      else if (r2 !== null) {
        auto = r2; src = SRC.R2;
        if (plan3[loc]) flag = FLAG.WAIT3;
        else if (r1 !== null && r2 !== r1 && r2 !== book) flag = FLAG.ODD;
      }
      else if (r1 !== null) { auto = r1; src = SRC.R1; if (plan3[loc]) flag = FLAG.WAIT3; else if (plan[loc]) flag = FLAG.WAIT; }
      else if (!isRealLoc(loc)) { auto = 0; src = SRC.GHOST; }
      else { auto = book; src = SRC.BOOK; flag = FLAG.NONE; }
      var final = auto;
      var old = any.old, e = ed[id] === undefined && old ? ed[old] : ed[id];   // ยอดที่แก้ไว้ก่อนเทียบ PO ด้วยเลขหลัก (id มี PO เต็ม)
      if (typeof e === 'number' && isFinite(e) && e >= 0 && (e !== auto || flag === FLAG.NONE)) {
        final = e;
        if (flag === FLAG.NONE) flag = FLAG.HAND;
        src = SRC.EDIT;
      }
      final = round3(final);
      var adj = round3(final - book);
      var g1 = s.L1 ? s.L1.group : '', g2 = s.L2 ? s.L2.group : '', g3 = s.L3 ? s.L3.group : '';
      var group = !adj ? (src === SRC.BOOK || flag === FLAG.HAND ? G.LEFT : G.OK)
        : src === SRC.EDIT ? SRC.EDIT
        : src === SRC.GHOST ? SRC.GHOST
        : src === SRC.R3 && g3 && g3 !== G.OK && g3 !== G.LEFT ? g3
        : src === SRC.R2 && g2 && g2 !== G.OK && g2 !== G.LEFT ? g2
        : src === SRC.R1 && g1 && g1 !== G.OK && g1 !== G.LEFT ? g1
        : adj < 0 ? G.SHORT : G.OVER;
      return {
        id: id, loc: loc, row: L.row, zone: L.zone, k: L.k, sku: L.sku, long: L.long,
        name: L.name || (s.L1 && s.L1.name) || '', lot: L.lot, po: L.po,
        book: book, r1: r1, aud: s.L1 ? s.L1.aud : null, r2: r2, r3: r3, auto: round3(auto), final: final, adj: adj,
        src: src, flag: flag, plan: !!plan[loc], plan3: !!plan3[loc], group: group, g1: g1, g2: g2, g3: g3,
        note: (s.L3 && s.L3.note) || (s.L2 && s.L2.note) || (s.L1 && s.L1.note) || '',
        team: s.L1 ? s.L1.team : '', who: s.L1 ? s.L1.who : [], team2: s.L2 ? s.L2.team : '', who2: s.L2 ? s.L2.who : [],
        team3: s.L3 ? s.L3.team : '', who3: s.L3 ? s.L3.who : [],
      };
    });

    ((res1 && res1.skipped) || []).forEach(function (L) {
      /* ตั้งไม่นับทีหลัง แต่โลนั้นนับรอบ 2 ไปแล้ว: ใช้ผลนับ (มีแถวอยู่แล้ว) ไม่ยกยอดสมุดซ้ำ */
      if (by[L.id] || done2[L.loc] || done3[L.loc]) return;
      var final = L.book, src = SRC.SKIP, e = ed[L.id] === undefined && L.old ? ed[L.old] : ed[L.id];
      if (typeof e === 'number' && isFinite(e) && e >= 0 && e !== final) { final = round3(e); src = SRC.EDIT; }
      var adj = round3(final - L.book);
      out.push({
        id: L.id, loc: L.loc, row: L.row, zone: L.zone, k: L.k, sku: L.sku, long: L.long, name: L.name, lot: L.lot, po: L.po,
        book: L.book, r1: null, aud: null, r2: null, r3: null, auto: L.book, final: final, adj: adj,
        src: src, flag: '', plan: false, plan3: false, group: adj ? SRC.EDIT : SRC.SKIP, g1: '', g2: '', g3: '',
        note: 'แถว ' + L.row + ' ตั้งไว้ไม่นับรอบนี้ ยกยอดสมุดไปสมุดใหม่' + (L.note ? ' · ' + L.note : ''), team: '', who: [], team2: '', who2: [], team3: '', who3: [],
      });
    });

    /* ของในโลที่ไม่มีจริงไปอยู่ไหน: โลที่นับเกิน SKU เดียวกัน (LOT/PO ตรงขึ้นก่อน) */
    var plus = {};
    out.forEach(function (l) { if (l.adj > 0) (plus[l.k] = plus[l.k] || []).push(l); });
    out.forEach(function (l) {
      if (l.src !== SRC.GHOST) return;
      var same = function (h) { return h.lot === l.lot && poKey(h.po) === poKey(l.po) ? 1 : 0; };
      var hit = (plus[l.k] || []).slice().sort(function (a, b) { return same(b) - same(a) || locCmp(a.loc, b.loc); });
      var seen = {}, where = [];
      hit.forEach(function (h) { if (!seen[h.loc] && where.length < 3) { seen[h.loc] = 1; where.push(h.loc + ' +' + f3(h.adj)); } });
      l.note = 'ชื่อโลนี้ไม่มีจริง (พิมพ์ผิดในสมุด) ไม่มีใครนับ ยอดเป็น 0' + (where.length ? ' · นับเกินที่ ' + where.join(', ') : '');
    });
    return out.sort(function (a, b) { return locCmp(a.loc, b.loc) || natCmp(a.sku, b.sku) || natCmp(a.lot, b.lot) || natCmp(a.po, b.po); });
  }

  /**
   * ก่อนปิดรอบ: โลจริงที่มีของในสมุดแต่ไม่มีใครนับ (ห้ามปิด ต้องนับรอบ 2 หรือหัวหน้าใส่ยอดเอง)
   * และโลว่างในสมุดที่ไม่มีใครไปดู (เตือนเฉย ๆ อาจมีของที่สมุดไม่รู้)
   * @returns {{block: Array<{loc, lines, qty}>, empty: string[]}}
   */
  function closeCheck(fin, res1, res2, res3) {
    var by = {}, block = [];
    (fin || []).forEach(function (l) {
      if (l.flag !== FLAG.NONE) return;
      if (!by[l.loc]) { by[l.loc] = { loc: l.loc, lines: 0, qty: 0 }; block.push(by[l.loc]); }
      by[l.loc].lines++;
      by[l.loc].qty = round3(by[l.loc].qty + l.book);
    });
    var done2 = {};
    ((res2 && res2.done) || []).concat((res3 && res3.done) || []).forEach(function (u) { done2[u] = 1; });
    var empty = [];
    ((res1 && res1.lines) || []).forEach(function (L) {
      if (L.group === G.LEFT && !L.sku && !L.long && !done2[L.loc] && isRealLoc(L.loc)) empty.push(L.loc);
    });
    return { block: block.sort(function (a, b) { return locCmp(a.loc, b.loc); }), empty: empty.sort(locCmp) };
  }

  /** ยอดรวมของยอดสุดท้าย ให้แถบบนหน้าปิดรอบและช่องสรุปในไฟล์ Excel */
  function finalTotals(fin) {
    var t = { lines: 0, adjLines: 0, book: 0, final: 0, plus: 0, minus: 0, net: 0, src: {}, flag: {} };
    (fin || []).forEach(function (l) {
      t.lines++;
      t.book = round3(t.book + l.book);
      t.final = round3(t.final + l.final);
      if (l.adj > 0) t.plus = round3(t.plus + l.adj);
      if (l.adj < 0) t.minus = round3(t.minus - l.adj);
      if (l.adj) t.adjLines++;
      t.src[l.src] = (t.src[l.src] || 0) + 1;
      if (l.flag) t.flag[l.flag] = (t.flag[l.flag] || 0) + 1;
    });
    t.net = round3(t.final - t.book);
    return t;
  }

  /* ── รายงานปิดรอบให้เจ้านาย ──────────────────────────────────────────── */

  /** % ทศนิยมหนึ่งตำแหน่ง · ไม่มีตัวหาร = null (หน้าเว็บขึ้น —) */
  function pct1(n, d) { return d ? Math.round(n * 1000 / d) / 10 : null; }

  /** เวลาทำงานจริง (ms) จากเวลาของแถวที่ส่งมา หักช่วงที่เงียบนานเกิน gap นาที (พัก กินข้าว ข้ามคืน) */
  function workMs(times, gap) {
    var T = (times || []).filter(function (t) { return t > 0; }).sort(function (a, b) { return a - b; });
    var g = (gap || CTRL.gap) * MIN_MS, w = 0;
    for (var i = 1; i < T.length; i++) { var d = T[i] - T[i - 1]; if (d <= g) w += d; }
    return w;
  }

  /**
   * ราคาต่อชิ้นที่วางจาก Excel: SKU (หรือ SKU เต็ม) กับราคา บรรทัดละตัว
   * คั่นด้วยแท็บ (คัดลอกจาก Excel) หรือจุลภาค / ช่องว่าง · มีหลายคอลัมน์ใช้คอลัมน์แรกเป็น SKU คอลัมน์ตัวเลขสุดท้ายเป็นราคา
   * บรรทัดหัวตาราง / ไม่มีตัวเลข = ข้าม (นับใน bad ถ้ามี SKU แต่ไม่มีราคา)
   * @returns {{map: Object<string, number>, n: number, bad: number}} map ใช้ norm(SKU) เป็นคีย์
   */
  function parsePrices(text) {
    var map = {}, n = 0, bad = 0;
    String(text || '').split(/\r?\n/).forEach(function (line, i) {
      if (!line.trim()) return;
      var cells = line.indexOf('\t') !== -1 ? line.split('\t') : line.trim().split(/\s*[;,]\s*|\s+/);
      cells = cells.map(function (c) { return c.trim(); });
      var key = norm(cells[0]);
      if (!key) return;
      var price = null;
      for (var j = cells.length - 1; j >= 1; j--) {
        var v = cells[j].replace(/[฿,\s]/g, '').replace(/บาท$/, '');
        if (v !== '' && isFinite(+v) && +v >= 0) { price = +v; break; }
      }
      if (price === null) { if (i > 0 || cells.length < 2) bad++; return; }
      if (map[key] === undefined) n++;
      map[key] = round3(price);
    });
    return { map: map, n: n, bad: bad };
  }

  /**
   * รายงานปิดรอบหน้าเดียว: ความแม่นยำ ขาด/เกิน (จำนวน + มูลค่าถ้ามีราคา) แยกโซน ทีม กลุ่มปัญหา และ SKU ที่ต่างมากสุด
   *   lines   = ยอดสุดท้าย (finalLines หรือแถวสรุปที่อนุมัติแล้ว) ใช้ loc sku long name book r1 aud r2 final adj group src (team ถ้ามี)
   *   entries = บันทึกนับของรอบ ใช้หาทีมที่นับรอบ 1 ของแต่ละโล เวลา คนนับ ความเร็ว (ไม่มีก็ได้ ตารางทีมจะว่าง)
   *   teams   = ทีมของรอบ (ชื่อทีม ลำดับ)   prices = parsePrices().map   top = จำนวน SKU ที่ต่างมากสุด (10)
   *
   * ความแม่นยำนับเฉพาะรายการที่มีคนนับ (รายการที่ใช้ยอดสมุดเพราะไม่มีใครนับ ไม่เอามาคิด จะได้ไม่ดูดีเกินจริง)
   *   Location = โลที่ทุกรายการตรงสมุด / โลที่นับ        SKU = SKU ที่รวมทุกโลแล้วยอดตรง (ของวางผิดโลหักกันได้)
   *   ยอดตรง   = 1 − ผลรวมที่ต่าง (ไม่สนเครื่องหมาย) / ยอดสมุด   นับครั้งแรกถูก = รอบ 1 ตรงกับยอดสุดท้าย
   * นับครั้งแรกถูกมีความหมายเมื่อมีการตรวจซ้ำแล้ว (นับรอบ 2 หรือหัวหน้าแก้) ก่อนนั้นยอดสุดท้ายคือรอบ 1 เอง ได้ 100% เสมอ
   * จึงคืน null (checked = 0) ทั้งรวมและรายทีม
   */
  function closeReport(o) {
    o = o || {};
    var lines = o.lines || [], prices = o.prices || {}, hasPrice = Object.keys(prices).length > 0;
    var tName = {}, tOrder = {};
    /* ทีมรอบ 2 ใช้รหัสเดียวกับรอบ 1 ต่อท้ายรายการ ลำดับกับชื่อเอาจากที่เจอครั้งแรก (รอบ 1) */
    (o.teams || []).forEach(function (t, i) {
      if (!(t.id in tOrder)) { tName[t.id] = t.name || t.id; tOrder[t.id] = i; }
    });
    function priceOf(l) {
      var p = prices[norm(l.long)];
      if (p === undefined) p = prices[norm(l.sku)];
      return typeof p === 'number' && isFinite(p) ? p : null;
    }
    function money(v) { return Math.round(v * 100) / 100; }

    /* ทีมที่นับรอบ 1 ของแต่ละโล = ทีม Inventory ที่ส่งแถวแรกของโลนั้น · เวลา คนนับ ต่อทีม */
    var eff = effective(o.entries || []);
    var locTeam = {}, locAt = {}, team = {}, allTimes = [], people = {}, r2Locs = {};
    function T(id) {
      if (!team[id]) team[id] = { id: id, name: tName[id] || id || 'ไม่รู้ทีม', locs: {}, r2: {}, who: {}, times: [], done: {}, lines: 0, wrong: 0, first: 0, adj: 0 };
      return team[id];
    }
    eff.forEach(function (e) {
      var at = countedAt(e), u = up(e.loc);
      if (at) allTimes.push(at);
      if (e.who) people[e.who] = 1;
      if (e.kind === 'Audit') return;
      if ((e.pass || 1) >= 2) { r2Locs[u] = 1; if (e.team) T(e.team).r2[u] = 1; return; }
      if (!e.team) return;
      var t = T(e.team);
      t.locs[u] = 1;
      if (e.who) t.who[e.who] = 1;
      if (at) t.times.push(at);
      if (!locAt[u] || (at && at < locAt[u])) { locAt[u] = at || locAt[u] || 1; locTeam[u] = e.team; }
      if (at && (!t.done[u] || at < t.done[u])) t.done[u] = at;
    });

    var tot = finalTotals(lines);
    /* นับจริง = มีผลนับรอบ 1 2 หรือ 3 (ยอดสมุด ตั้งไว้ไม่นับ โลไม่มีจริง หัวหน้าใส่ยอดเอง ไม่ใช่ผลนับ) */
    function has(v) { return v !== null && v !== undefined; }
    function wasCounted(l) { return has(l.r1) || has(l.r2) || has(l.r3); }
    var counted = lines.filter(wasCounted);
    var leftBy = { book: 0, skip: 0, ghost: 0, hand: 0 };
    lines.forEach(function (l) {
      if (wasCounted(l)) return;
      if (l.flag === FLAG.HAND) leftBy.hand++;
      else if (l.src === SRC.SKIP) leftBy.skip++;
      else if (l.src === SRC.GHOST) leftBy.ghost++;
      else leftBy.book++;
    });
    var acc = { line: { n: counted.length, ok: 0 }, loc: { n: 0, ok: 0 }, sku: { n: 0, ok: 0 }, qty: null, diff: 0, book: 0 };
    var first = { n: 0, ok: 0, checked: 0 }, audit = { n: 0, ok: 0 };
    var locBad = {}, skuNet = {}, zones = {}, groups = {}, top = {}, recount = {};
    var value = { has: hasPrice, plus: 0, minus: 0, net: 0, missing: 0, priced: 0 };
    var missing = {};

    lines.forEach(function (l) {
      var u = up(l.loc), z = parseLoc(u).zone, k = norm(l.long || l.sku);
      var p = priceOf(l), val = p === null ? 0 : money(l.adj * p);
      var zr = zones[z] = zones[z] || { zone: z, locs: {}, lines: 0, ok: 0, left: 0, plus: 0, minus: 0, net: 0, val: 0 };
      if (l.adj) {
        if (p === null) missing[k] = 1;
        else {
          if (val > 0) value.plus = money(value.plus + val); else value.minus = money(value.minus - val);
          value.net = money(value.net + val);
        }
        var g = groups[l.group] = groups[l.group] || { group: l.group, n: 0, qty: 0, val: 0 };
        g.n++; g.qty = round3(g.qty + Math.abs(l.adj)); g.val = money(g.val + val);
        var tp = top[k] = top[k] || { sku: l.sku, long: l.long, name: l.name, plus: 0, minus: 0, net: 0, val: 0, locs: {}, price: p };
        if (l.adj > 0) tp.plus = round3(tp.plus + l.adj); else tp.minus = round3(tp.minus - l.adj);
        tp.net = round3(tp.net + l.adj); tp.val = money(tp.val + val); tp.locs[u] = 1;
        if (!tp.name && l.name) tp.name = l.name;
      }
      if (!wasCounted(l)) { zr.left++; return; }
      /* นับแล้ว */
      zr.locs[u] = 1; zr.lines++;
      if (!l.adj) { acc.line.ok++; zr.ok++; if (!(u in locBad)) locBad[u] = 0; } else locBad[u] = 1;
      if (l.adj > 0) zr.plus = round3(zr.plus + l.adj);
      if (l.adj < 0) zr.minus = round3(zr.minus - l.adj);
      zr.net = round3(zr.net + l.adj); zr.val = money(zr.val + val);
      skuNet[k] = round3((skuNet[k] || 0) + l.adj);
      acc.diff = round3(acc.diff + Math.abs(l.adj)); acc.book = round3(acc.book + l.book);
      if (has(l.r2) || has(l.r3)) recount[u] = 1;
      if (has(l.r2) || has(l.r3) || l.src === SRC.EDIT) first.checked++;
      if (l.r1 !== null && l.r1 !== undefined) {
        first.n++;
        var right = l.r1 === l.final;
        if (right) first.ok++;
        var tid = locTeam[u] || l.team || '';
        if (tid || o.entries) {
          var tt = T(tid);
          tt.lines++; if (right) tt.first++; else tt.wrong++;
          if (l.adj) tt.adj++;
        }
      }
      if (l.aud !== null && l.aud !== undefined && l.r1 !== null && l.r1 !== undefined) { audit.n++; if (l.aud === l.r1) audit.ok++; }
    });

    Object.keys(locBad).forEach(function (u) { acc.loc.n++; if (!locBad[u]) acc.loc.ok++; });
    Object.keys(skuNet).forEach(function (k) { acc.sku.n++; if (!skuNet[k]) acc.sku.ok++; });
    ['line', 'loc', 'sku'].forEach(function (x) { acc[x].pct = pct1(acc[x].ok, acc[x].n); });
    acc.qty = acc.book > 0 ? Math.max(0, Math.round((1 - acc.diff / acc.book) * 1000) / 10) : null;
    first.pct = first.checked ? pct1(first.ok, first.n) : null;
    audit.pct = pct1(audit.ok, audit.n);
    value.missing = Object.keys(missing).length;
    value.priced = Object.keys(top).length - value.missing;

    var gOrder = GROUPS.concat([SRC.GHOST, SRC.EDIT]);
    var gl = Object.keys(groups).map(function (g) { return groups[g]; }).sort(function (a, b) {
      var x = gOrder.indexOf(a.group), y = gOrder.indexOf(b.group);
      return (x === -1 ? 99 : x) - (y === -1 ? 99 : y) || b.qty - a.qty;
    });
    var zl = Object.keys(zones).map(function (z) {
      var r = zones[z];
      r.locs = Object.keys(r.locs).length;
      r.pct = pct1(r.ok, r.lines);
      return r;
    }).sort(function (a, b) { return zoneRank(a.zone) - zoneRank(b.zone) || natCmp(a.zone, b.zone); });

    var tl = Object.keys(team).map(function (id) {
      var t = team[id], locs = Object.keys(t.locs).length, ms = workMs(t.times, CTRL.gap);
      var times = t.times.slice().sort(function (a, b) { return a - b; });
      return {
        id: id, name: t.name, locs: locs, r2: Object.keys(t.r2).length, people: Object.keys(t.who).sort(), lines: t.lines, wrong: t.wrong, adj: t.adj,
        first: first.checked ? pct1(t.first, t.lines) : null, start: times[0] || 0, end: times[times.length - 1] || 0, workMin: Math.round(ms / MIN_MS),
        pace: ms >= 5 * MIN_MS && locs > 1 ? Math.round(locs * 36000000 / ms) / 10 : null,
      };
    }).filter(function (t) { return t.locs || t.lines || t.r2; }).sort(function (a, b) {
      var x = a.id in tOrder ? tOrder[a.id] : 999, y = b.id in tOrder ? tOrder[b.id] : 999;
      return x - y || natCmp(a.name, b.name);
    });

    var tops = Object.keys(top).map(function (k) { var t = top[k]; t.locs = Object.keys(t.locs).length; return t; })
      .filter(function (t) { return t.net; })
      .sort(function (a, b) { return (hasPrice ? Math.abs(b.val) - Math.abs(a.val) : 0) || Math.abs(b.net) - Math.abs(a.net) || natCmp(a.sku, b.sku); });
    var times = allTimes.sort(function (a, b) { return a - b; });
    var countedLocs = Object.keys(locBad).length;

    return {
      tot: tot, acc: acc, first: first, audit: audit, value: value,
      counted: { lines: counted.length, locs: countedLocs }, left: lines.length - counted.length, leftBy: leftBy,
      recount: { locs: Object.keys(recount).length, pct: pct1(Object.keys(recount).length, countedLocs), entered: Object.keys(r2Locs).length },
      groups: gl, zones: zl, teams: tl, top: tops.slice(0, o.top || 10), topMore: Math.max(0, tops.length - (o.top || 10)),
      span: { start: times[0] || 0, end: times[times.length - 1] || 0, workMin: Math.round(workMs(times, CTRL.gap) / MIN_MS), people: Object.keys(people).length },
    };
  }

  /* ── ตั้งต้นสมุด Transaction ใหม่จากยอดนับ ──────────────────────────────
     หลังนับใหญ่ สมุดเริ่มใหม่: สำรองของเดิมไว้ แล้ววางยอดที่นับได้เป็นแถวรับ (Note "Stock Count …") กองละแถว
     สมุดไม่มีช่องวันที่ วันรับของ PO อยู่ใน Note แบบ "GR dd-mm-yy" แถวนับจึงพ่วง " · GR dd-mm-yy" ของวันรับแรกไว้
     หน้า FIFO จะยังเรียง PO ตามวันรับได้ (ไม่ใส่ "GR" ขึ้นต้น เพราะจะกลายเป็นแถวรับเข้าวันนั้น รายงานรายเดือนเพี้ยน)
     ของที่นับได้แต่ไม่รู้ LOT / PO (ไม่มีป้าย) เติมจากแถว GR ล่าสุดย้อนหลัง: ขายแบบ FIFO ของที่เหลือคือของที่รับเข้าล่าสุด */

  var OPEN_HEAD = ['SKU', 'SKU', 'Product Name', 'LOT', 'PO', 'Location เบิก', 'Location รับ', 'QTY', 'รับ/เบิก', 'Note', 'Status', 'NAME'];
  var EST_NOTE = 'ประมาณ LOT/PO จาก GR';

  /** LOT / PO ที่ไม่รู้: ว่าง หรือ 0 ล้วน (LOT 0.11 = ล็อต 11 ปีก่อน รู้แล้ว) */
  function unknownCode(v) { var s = up(v); return !s || /^0+(\.0+)?$/.test(s); }

  /** 'yyyy-mm-dd' → 'dd-mm-yy' แบบที่ทีมพิมพ์ในสมุด (GR 02-10-26) */
  function grText(d) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || ''); return m ? m[3] + '-' + m[2] + '-' + m[1].slice(2) : ''; }

  /** ชื่อรอบนับใน Note: Stock Count Q4/26 จากวันที่นับ */
  function countLabel(date) {
    var m = /^(\d{4})-(\d{2})/.exec(date || '');
    return m ? 'Stock Count Q' + Math.ceil(+m[2] / 3) + '/' + m[1].slice(2) : 'Stock Count';
  }

  /**
   * แถว GR ในสมุด (รับเข้าที่มี GR dd-mm-yy) ราย SKU: [{lot, po, qty, d}] กับวันรับแรกของ SKU|LOT|PO และของ SKU|PO
   * ใช้ทั้งเติม LOT/PO ที่ไม่รู้ และใส่วันรับใน Note ของแถวตั้งต้น
   */
  function grBook(fifo) {
    var f = fifo || {}, skus = f.skus || [], pos = f.pos || [], days = f.days || [];
    var rec = {}, first = {}, firstPo = {};
    (f.rows || []).forEach(function (r) {
      if (!((r[9] & 2) && (r[9] & 8)) || !(r[5] >= 0) || !(+r[6] > 0)) return;
      var sk = skus[r[1]] || [], k = norm(sk[1] || sk[0]), d = r[8] >= 0 ? days[r[8]] || '' : '';
      if (!k || !d) return;
      var lot = r[2] === null || r[2] === undefined ? '' : String(r[2]).trim(), po = String(pos[r[3]] || '').trim();
      (rec[k] = rec[k] || []).push({ lot: lot, po: po, qty: +r[6], d: d });
      var a = k + '|' + up(lot) + '|' + up(po), b = k + '|' + up(po);
      /* เลขหลักด้วย (~) ให้กองที่ยอดสุดท้ายเป็นเลขหลัก (รวม -01 -02) หาวันรับเจอ */
      [a, k + '|' + up(lot) + '|~' + poKey(po)].forEach(function (x) { if (!first[x] || d < first[x]) first[x] = d; });
      [b, k + '|~' + poKey(po)].forEach(function (x) { if (!firstPo[x] || d < firstPo[x]) firstPo[x] = d; });
    });
    return { rec: rec, first: first, firstPo: firstPo };
  }

  /**
   * แถวตั้งต้นของสมุดใหม่
   *   lines = ยอดสุดท้าย (finalLines หรือแถวสรุปที่อนุมัติ) ใช้ loc sku long name lot po final src
   *   fifo  = คำตอบ tx-fifo ของสมุดเดิม (วันรับ PO กับแถว GR)   piles = ยอดตั้งต้นของรอบ ใช้หาโลที่ Status เปิด
   *   note  = 'Stock Count Q4/26'   name = ชื่อคนลง (ช่อง NAME)
   * เติม LOT/PO: กองที่รู้ LOT/PO ครบจองยอดของ LOT/PO นั้นก่อน ที่เหลือของแต่ละ LOT/PO ของ SKU นั้น (ยอดรับรวม − ที่จอง)
   * แจกให้กองที่ไม่รู้ เริ่มจาก LOT/PO ที่รับล่าสุด กองที่รู้ครึ่งเดียว (รู้ LOT ไม่รู้ PO) ได้ก่อนและเลือกได้เฉพาะที่ตรงส่วนที่รู้
   * แถว GR ไม่พอ = ส่วนที่เหลือคง LOT/PO เดิม (left)
   * @returns {{rows: Array, info: Array, est: Array, tot: Object}}
   *   rows = แถว A–L ตาม OPEN_HEAD (ยอด 0 ไม่ลง)   info = คู่กับ rows: {kind: '' | 'est' | 'left', src, open}
   *   est = [{loc, sku, long, name, lot, po, qty, to: [{lot, po, qty, gr}], left}]
   */
  function openingRows(o) {
    o = o || {};
    var note = String(o.note || 'Stock Count').trim(), name = String(o.name || '').trim();
    var g = grBook(o.fifo);
    var openLoc = {};
    (o.piles || []).forEach(function (p) { if (p[7]) openLoc[up(p[0])] = 1; });
    var lines = (o.lines || []).filter(function (l) { return (l.sku || l.long) && l.final > 0; });
    var key = function (l) { return norm(l.long || l.sku); };

    var claim = {};
    lines.forEach(function (l) {
      if (unknownCode(l.lot) || unknownCode(l.po)) return;
      var c = key(l) + '|' + up(l.lot) + '|' + poKey(l.po);
      claim[c] = round3((claim[c] || 0) + l.final);
    });
    var pools = {};
    function pool(k) {
      if (pools[k]) return pools[k];
      var by = {}, list = [];
      (g.rec[k] || []).forEach(function (r) {
        if (unknownCode(r.lot) || unknownCode(r.po)) return;
        var id = up(r.lot) + '|' + poKey(r.po);
        if (!by[id]) { by[id] = { lot: r.lot, po: r.po, qty: 0, d: r.d }; list.push(by[id]); }
        else if (norm(by[id].po) !== norm(r.po)) by[id].po = poBase(r.po);   // PO เดียวกันที่ทยอยรับหลายวัน = เลขหลัก
        by[id].qty = round3(by[id].qty + r.qty);
        if (r.d > by[id].d) by[id].d = r.d;
      });
      list.forEach(function (x) { x.left = Math.max(0, round3(x.qty - (claim[k + '|' + up(x.lot) + '|' + poKey(x.po)] || 0))); });
      list.sort(function (a, b) { return a.d < b.d ? 1 : a.d > b.d ? -1 : natCmp(b.po, a.po) || natCmp(b.lot, a.lot); });
      return (pools[k] = list);
    }
    function gr(k, lot, po) {
      return g.first[k + '|' + up(lot) + '|' + up(po)] || g.first[k + '|' + up(lot) + '|~' + poKey(po)] ||
        g.firstPo[k + '|' + up(po)] || g.firstPo[k + '|~' + poKey(po)] || '';
    }

    var parts = [], est = [];
    function part(l, lot, po, qty, kind) {
      var k = key(l), d = kind === 'left' ? '' : gr(k, lot, po);
      parts.push({ l: l, lot: lot, po: po, qty: round3(qty), kind: kind, gr: d });
      return d;
    }
    var unknown = [];
    lines.forEach(function (l) {
      var uL = unknownCode(l.lot), uP = unknownCode(l.po);
      if (!uL && !uP) part(l, l.lot, l.po, l.final, '');
      else unknown.push({ l: l, uL: uL, uP: uP });
    });
    /* รู้ครึ่งเดียวก่อน (เลือกได้น้อยกว่า) แล้วค่อยไม่รู้ทั้งคู่ ในกลุ่มเดียวกันเรียงตามทางเดิน */
    unknown.sort(function (a, b) { return (a.uL && a.uP) - (b.uL && b.uP) || locCmp(a.l.loc, b.l.loc) || natCmp(a.l.sku, b.l.sku); });
    unknown.forEach(function (u) {
      var l = u.l, need = l.final, to = [];
      pool(key(l)).forEach(function (x) {
        if (need <= 0 || x.left <= 0) return;
        if (!u.uL && up(x.lot) !== up(l.lot)) return;
        if (!u.uP && poKey(x.po) !== poKey(l.po)) return;
        var take = round3(Math.min(x.left, need));
        x.left = round3(x.left - take); need = round3(need - take);
        to.push({ lot: x.lot, po: x.po, qty: take, gr: part(l, x.lot, x.po, take, 'est') });
      });
      if (need > 0) part(l, l.lot, l.po, need, 'left');
      est.push({ loc: up(l.loc), sku: l.sku, long: l.long, name: l.name, lot: l.lot, po: l.po, qty: l.final, to: to, left: need > 0 ? need : 0 });
    });

    parts.sort(function (a, b) {
      return locCmp(a.l.loc, b.l.loc) || natCmp(a.l.long || a.l.sku, b.l.long || b.l.sku) || natCmp(a.lot, b.lot) || natCmp(a.po, b.po);
    });
    var tot = { rows: 0, qty: 0, lines: lines.length, est: { lines: est.length, qty: 0, left: 0 }, book: 0, skip: 0, hand: 0, open: 0, noGr: 0, neg: { lines: 0, qty: 0 } };
    /* ยอดติดลบ (โลที่ไม่มีใครนับ ใช้ยอดสมุดที่ติดลบ) ลงสมุดใหม่ไม่ได้ ถือเป็น 0 แล้วบอกไว้ */
    (o.lines || []).forEach(function (l) { if ((l.sku || l.long) && l.final < 0) { tot.neg.lines++; tot.neg.qty = round3(tot.neg.qty + l.final); } });
    var openSeen = {}, info = [];
    var rows = parts.map(function (p) {
      var l = p.l, loc = up(l.loc), st = openLoc[loc] ? 'เปิด' : '';
      var n = note + (p.gr ? ' · GR ' + grText(p.gr) : '') + (p.kind === 'est' ? ' · ' + EST_NOTE : '');
      tot.rows++; tot.qty = round3(tot.qty + p.qty);
      if (p.kind === 'est') tot.est.qty = round3(tot.est.qty + p.qty);
      if (p.kind === 'left') tot.est.left = round3(tot.est.left + p.qty);
      if (!p.gr && p.kind !== 'left') tot.noGr++;
      if (st && !openSeen[loc]) { openSeen[loc] = 1; tot.open++; }
      info.push({ kind: p.kind, src: l.src || '', flag: l.flag || '', open: !!st });
      return [l.sku || '', l.long || '', l.name || '', p.lot === null || p.lot === undefined ? '' : String(p.lot), p.po === null || p.po === undefined ? '' : String(p.po),
        '', loc, p.qty, 'รับ', n, st, name];
    });
    lines.forEach(function (l) {
      if (l.src === SRC.BOOK) tot.book++;
      if (l.src === SRC.SKIP) tot.skip++;
      if (l.flag === FLAG.HAND) tot.hand++;
    });
    return { rows: rows, info: info, est: est, tot: tot };
  }

  /**
   * เช็คสมุดใหม่หลังวาง: เอาแถวนับสต๊อก (Note มี Stock Count) จาก tx-fifo ของสมุดใหม่มาคิดยอดราย Location × SKU × LOT × PO
   * เทียบกับแถวตั้งต้นที่ควรวาง แถวอื่นหลังตั้งต้น (เปิดคลังแล้ว) ไม่เอามาคิด
   * rows ใช้แค่ช่อง SKU (0, 1) LOT (3) PO (4) Location รับ (6) QTY (7)
   * mixed = แถวที่ไม่ใช่แถวนับแต่อยู่ก่อนแถวนับแถวสุดท้าย = ของเดิมยังลบไม่หมด หรือวางแทรกกลาง
   * loose = เทียบแค่ Location × SKU (ไม่มีไฟล์ที่โหลดไว้ในเครื่อง ใช้ยอดสุดท้ายของรอบแทน LOT/PO ที่ประมาณจึงเทียบไม่ได้)
   * @returns {{ok: boolean, rows: number, want: number, got: number, mixed: number, first: number, diff: Array<{loc, sku, lot, po, want, got}>}}
   */
  function openingCheck(fifo, rows, loose) {
    var f = fifo || {}, skus = f.skus || [], pos = f.pos || [], locs = f.locs || [];
    var want = {}, got = {}, info = {}, n = 0, last = 0;
    function k(loc, sku, lot, po) { return up(loc) + '|' + norm(sku) + (loose ? '' : '|' + up(lot) + '|' + up(po)); }
    (rows || []).forEach(function (r) {
      var x = k(r[6], r[1] || r[0], r[3], r[4]);
      want[x] = round3((want[x] || 0) + (+r[7] || 0));
      info[x] = { loc: up(r[6]), sku: r[0] || r[1], lot: loose ? '' : r[3], po: loose ? '' : r[4] };
    });
    (f.rows || []).forEach(function (r) {
      if (!(r[9] & 4) || !(r[5] >= 0)) return;
      n++;
      if (r[0] > last) last = r[0];
      var sk = skus[r[1]] || [];
      var x = k(locs[r[5]], sk[1] || sk[0], r[2] === null || r[2] === undefined ? '' : r[2], pos[r[3]] || '');
      got[x] = round3((got[x] || 0) + (+r[6] || 0));
      if (!info[x]) info[x] = { loc: up(locs[r[5]]), sku: sk[0] || sk[1], lot: loose ? '' : r[2], po: loose ? '' : pos[r[3]] || '' };
    });
    var diff = [], wantQ = 0, gotQ = 0;
    Object.keys(info).forEach(function (x) {
      var a = want[x] || 0, b = got[x] || 0;
      wantQ = round3(wantQ + a); gotQ = round3(gotQ + b);
      if (round3(a - b)) diff.push({ loc: info[x].loc, sku: info[x].sku, lot: info[x].lot, po: info[x].po, want: a, got: b });
    });
    diff.sort(function (a, b) { return locCmp(a.loc, b.loc) || natCmp(a.sku, b.sku); });
    var mixed = 0, first = 0;
    (f.rows || []).forEach(function (r) {
      if (r[9] & 4 || !(r[0] < last)) return;
      mixed++;
      if (!first || r[0] < first) first = r[0];
    });
    return { ok: !diff.length && n > 0 && !mixed, rows: n, want: wantQ, got: gotQ, mixed: mixed, first: first, diff: diff };
  }

  /** LOT 8 / PO 9900000001 ที่เป็นข้อความ → ตัวเลขแบบที่ทีมพิมพ์ลงสมุด เลขที่มี 0 นำหน้า (08) หรือยาวเกินคงเป็นข้อความ */
  function sheetNum(v) {
    var s = String(v == null ? '' : v).trim();
    return /^(0|[1-9]\d{0,14})(\.\d+)?$/.test(s) ? Number(s) : s;
  }

  /**
   * ไฟล์ Excel ตั้งต้นสมุด สี่ชีต: ยอดตั้งต้น (A–L วางลงแท็บ Transaction ได้ทันที) · ประมาณ LOT-PO · วิธีวาง · สรุป
   * res = openingRows   meta = {id, name, date, cutoff, approvedBy, approvedAt, note, who, final, lastRow, moves: movesAfter}
   */
  function openingBook(res, meta) {
    var m = meta || {}, o = res || {}, t = o.tot || {}, rows = o.rows || [], mv = m.moves || [];
    var est = t.est || { lines: 0, qty: 0, left: 0 }, neg = t.neg || { lines: 0, qty: 0 };
    var a1 = [OPEN_HEAD.slice()].concat(rows.map(function (r) {
      return r.map(function (v, i) { return i === 3 || i === 4 ? sheetNum(v) : v; });
    }));
    var a2 = [['Location', 'SKU', 'SKU เต็ม', 'ชื่อสินค้า', 'LOT ที่นับ', 'PO ที่นับ', 'จำนวนที่นับ', 'ลง LOT', 'ลง PO', 'จำนวน', 'วันรับ (GR)']];
    (o.est || []).forEach(function (e) {
      e.to.forEach(function (x) { a2.push([e.loc, e.sku, e.long, e.name, e.lot, e.po, e.qty, sheetNum(x.lot), sheetNum(x.po), x.qty, grText(x.gr)]); });
      if (e.left) a2.push([e.loc, e.sku, e.long, e.name, e.lot, e.po, e.qty, 'ยังไม่รู้', 'ยังไม่รู้', e.left, 'GR ในสมุดเดิมไม่พอ']);
    });
    var draft = !m.approvedBy;
    var rowsAfter = !mv.length ? '' : mv.length === 1 ? String(mv[0].row) : mv[0].row + ' ถึง ' + mv[mv.length - 1].row;
    var steps = [
      draft ? 'ไฟล์นี้เป็นร่าง (ยังไม่อนุมัติยอด) ใช้ดูอย่างเดียว ห้ามวางลงสมุดจริง — อนุมัติและปิดรอบก่อน แล้วโหลดไฟล์ใหม่'
        : 'ทำหลังอนุมัติและปิดรอบแล้ว ก่อนเปิดคลัง ระหว่างนี้ห้ามใครลงสมุด',
      'สำรองสมุดเดิม: เปิดไฟล์ Transaction › ไฟล์ › ทำสำเนา ตั้งชื่อ "Transaction ก่อน ' + (m.note || 'Stock Count') + '" เก็บถาวร ห้ามลบ',
      'ไฟล์จริง แท็บ Transaction: เลือกแถว 2 ถึงแถวสุดท้าย › ลบแถว (หัวตารางแถว 1 และแท็บอื่นเก็บไว้เหมือนเดิม)',
      'แท็บ ยอดก่อนนับ (ถ้ามี) เป็นของรอบนับก่อน ลบข้อมูลออกเหลือหัวตาราง ไม่งั้นหน้า LOT / PO จะเอายอดเก่ามาประมาณ LOT 0 ของรอบนี้',
      'ชีต ยอดตั้งต้น ในไฟล์นี้: คัดลอกแถว 2 ถึง ' + (rows.length + 1) + ' (A ถึง L ไม่เอาหัวตาราง) › วางที่ A2 ของแท็บ Transaction แบบค่าอย่างเดียว (Ctrl+Shift+V)',
      mv.length ? 'สมุดเดิมมีแถวหลังดึงยอดตั้งต้น ' + mv.length + ' แถว (แถว ' + rowsAfter + ') ของที่ขยับหลังนับเสร็จ คัดลอกจากไฟล์สำเนามาต่อท้าย · แถวที่เกิดระหว่างนับ ยอดนับรวมไว้แล้ว ไม่ต้องคัดลอก'
        : 'สมุดเดิมไม่มีแถวหลังดึงยอดตั้งต้น ไม่ต้องคัดลอกอะไรต่อ',
      'รอสำเนาที่หน้าเว็บอ่านอัปเดต 1–2 นาที › หน้านับสต๊อกใหญ่ แท็บตั้งต้นสมุด กด เช็คสมุดใหม่ ต้องขึ้น ✓ ตรงทุกกอง ก่อนเปิดคลัง',
      'แถวที่ LOT/PO ประมาณจาก GR ล่าสุด มีคำว่า "' + EST_NOTE + '" ต่อท้าย Note ดูว่ามาจากกองไหนที่ชีต ประมาณ LOT-PO',
      'อย่าแก้ Note ของแถวตั้งต้น: "GR วัน-เดือน-ปี" กับ "Q/ปี" ในนั้น แอปใช้บอกปีของ LOT (LOT ยังกรอก 1–12 เหมือนเดิมตลอดไป)',
    ];
    var a3 = [['ขั้น', 'ทำอะไร']].concat(steps.map(function (x, i) { return [i + 1, x]; }));
    var cell = function (v) { return v === null || v === undefined ? '' : v; };
    var a4 = [['หัวข้อ', 'ค่า'],
      ['รหัสรอบ', cell(m.id)], ['ชื่อรอบ', cell(m.name)], ['วันที่นับ', cell(m.date)], ['เวลาตัดยอด', cell(m.cutoff)],
      ['อนุมัติโดย', draft ? 'ยังไม่อนุมัติ (ร่าง ห้ามวางลงสมุดจริง)' : m.approvedBy], ['อนุมัติเมื่อ', cell(m.approvedAt)],
      ['Note', cell(m.note)], ['NAME', cell(m.who)],
      ['แถวตั้งต้น', rows.length], ['ชิ้นรวม', cell(t.qty)], ['ยอดนับสุดท้ายรวม', cell(m.final)],
      ['ยอดติดลบที่ไม่ลง (ถือเป็น 0)', neg.lines ? neg.lines + ' รายการ ' + neg.qty + ' ชิ้น' : 0],
      ['รายการที่ไม่ได้นับ (ใช้ยอดสมุด)', cell(t.book)],
      ['ประมาณ LOT/PO จาก GR', est.lines + ' รายการ ' + est.qty + ' ชิ้น'],
      ['ยังไม่รู้ LOT/PO (GR ไม่พอ)', est.left + ' ชิ้น'],
      ['โลเปิด (Status เปิด)', cell(t.open)],
      ['สมุดเดิม แถวสุดท้ายตอนดึงยอดตั้งต้น', cell(m.lastRow)],
      ['แถวหลังดึงยอดตั้งต้น', mv.length ? mv.length + ' แถว (แถว ' + rowsAfter + ')' : 0],
      ['หมายเหตุ', 'แอปไม่ได้แก้สมุด Transaction — วางเองตามชีตวิธีวาง แล้วกดเช็คสมุดใหม่ในแท็บตั้งต้นสมุด']];
    return [
      { name: 'ยอดตั้งต้น', aoa: a1, cols: [10, 16, 32, 7, 13, 9, 12, 8, 8, 46, 7, 12] },
      { name: 'ประมาณ LOT-PO', aoa: a2, cols: [12, 10, 16, 32, 9, 13, 10, 8, 13, 8, 18] },
      { name: 'วิธีวาง', aoa: a3, cols: [6, 120] },
      { name: 'สรุป', aoa: a4, cols: [32, 60] },
    ];
  }

  /* ── กระทบ TRcloud: ปรับคลัง WH-02 กับ WH-QA ให้เท่ายอดนับ ส่วนต่างโอนไป-กลับคลัง WH-Loss ──────────
     ยอดใน TRcloud มาจาก stock-api.gs (แท็บ Stock: NEW WH = WH-02, QA = WH-QA · แท็บ WH-Loss · แท็บ ราคาทุน)
     Location QA กับ IQA = คลัง WH-QA ที่เหลือ (รวม RIB) = WH-02 (ผู้ใช้บอก 2026-11-18)
     ไฟล์ที่ออกเป็นแบบเดียวกับแท็บ TRcloud เทียบ Report ในหน้าเช็คตัดสต๊อก (WmsCut.trcSheet) หนึ่งการโอน = ลดคลังต้นทาง + เพิ่มคลังปลายทาง */

  var WH = { MAIN: 'WH-02', QA: 'WH-QA', LOSS: 'WH-Loss' };
  var TRC_DEPT = 'IV';   // แผนกปรับยอดคลัง แบบเดียวกับ ADJUST_DEPT ใน cut-api.gs
  var TRC_HEAD = ['SKU', 'วันที่', 'จำนวนที่เพิ่มขึ้น', 'จำนวนที่ลดลง', '', '', 'ออเดอร์', 'แผนก', 'คลังสินค้า', 'ขนส่ง'];
  var G3 = {
    OK: 'ตรง', MOVE: 'ย้าย QA ↔ WH-02', FOUND: 'เจอของที่เคยหาย', LOSS: 'หายเพิ่ม', OVER: 'เกินเพิ่ม', BACK: 'หักกับที่เคยเกิน',
    NOTRC: 'ไม่มีในไฟล์ TRcloud', ONLY: 'ไม่เจอในคลัง',
  };
  var THAI = /[\u0E00-\u0E7F]/;

  /** คลังของ Location: QA, IQA (QA-01, IQA2 ก็ได้) = WH-QA นอกนั้น = WH-02 */
  function whOf(loc) { return /^I?QA(?![A-Z])/.test(up(loc)) ? WH.QA : WH.MAIN; }

  function trcNum(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var n = parseFloat(String(v == null ? '' : v).replace(/[,\s฿]/g, ''));
    return isFinite(n) ? n : 0;
  }

  /** คอลัมน์แรกที่ชื่อตรง re ไม่เจอ = คอลัมน์แรกที่ไม่ใช่ skip และค่าเป็นตัวเลข */
  function colOf(keys, row, res, skip) {
    for (var i = 0; i < res.length; i++) {
      for (var j = 0; j < keys.length; j++) if (keys[j] !== skip && res[i].test(String(keys[j]).trim())) return keys[j];
    }
    for (var k = 0; k < keys.length; k++) {
      var v = row[keys[k]];
      if (keys[k] !== skip && v !== '' && v !== null && isFinite(typeof v === 'number' ? v : String(v).replace(/,/g, ''))) return keys[k];
    }
    return '';
  }

  /**
   * คำตอบ stock-api.gs → {v, at, stock: {รหัส: {sku, name, main, qa}}, n, loss: {รหัส: จำนวน} | null, cost: {รหัส: ราคา} | null, tabs}
   * รับทั้งรุ่น 3 (?api=stock-all) และรุ่นเก่าที่ตอบ array ของแท็บ Stock (v = 2, ไม่มี loss / cost)
   * รหัส = norm(SKU) SKU ซ้ำหลายแถวบวกรวม
   */
  function trcParse(json) {
    if (!json) throw new Error('stock-api ไม่ได้ตอบอะไรมา');
    if (json.error) throw new Error('stock-api: ' + json.error);
    var old = Array.isArray(json);
    var rows = old ? json : json.stock;
    if (!Array.isArray(rows)) throw new Error('stock-api ตอบมาไม่ใช่ยอดสต๊อก');
    var out = { v: old ? 2 : +json.v || 0, at: old ? 0 : +json.at || 0, stock: {}, n: 0, loss: null, cost: null, tabs: (!old && json.tabs) || {}, cols: {} };
    var skuRe = [/^sku$/i, /^รหัสสินค้า$/, /รหัส/];
    rows.forEach(function (r) {
      var keys = Object.keys(r || {});
      var ks = colOf(keys, {}, skuRe), kq = colOf(keys, {}, [/^qa$/i, /\bqa\b/i]), kn = colOf(keys, {}, [/new.*wh/i, /^wh-?02$/i]);
      var kd = colOf(keys, {}, [/desc|ชื่อสินค้า|ชื่อ|product\s*name/i], ks);
      var code = ks ? String(r[ks] == null ? '' : r[ks]).trim() : '';
      if (!code) return;
      if (!kn) throw new Error('ชีต Stock ไม่มีคอลัมน์ NEW WH (คลัง WH-02)');
      var k = norm(code), x = out.stock[k];
      if (!x) { x = out.stock[k] = { sku: code, name: kd ? String(r[kd] || '') : '', main: 0, qa: 0 }; out.n++; }
      x.main = round3(x.main + trcNum(r[kn]));
      x.qa = round3(x.qa + (kq ? trcNum(r[kq]) : 0));
    });
    function side(list, res, label) {
      if (!Array.isArray(list)) return null;
      var m = {};
      list.forEach(function (r) {
        var keys = Object.keys(r || {});
        var ks = colOf(keys, {}, skuRe);
        var kv = ks ? colOf(keys, r, res, ks) : '';
        var code = ks ? String(r[ks] == null ? '' : r[ks]).trim() : '';
        if (!code || !kv) return;
        out.cols[label] = kv;
        var k = norm(code);
        m[k] = round3((m[k] || 0) + trcNum(r[kv]));
      });
      return m;
    }
    if (!old) {
      out.loss = side(json.loss, [/loss/i, /คงเหลือ|จำนวน|qty|total|ยอด/i], 'loss');
      out.cost = side(json.cost, [/ราคาทุน|ทุน|cost/i, /ราคา|price/i], 'cost');
      /* ยอด TRcloud ก่อนนับ (stock-api รุ่น 4 แท็บ Stock ก่อนนับ / WH-Loss ก่อนนับ) ให้แท็บตามหา diff · ราคาทุนใช้ชุดเดียวกัน
         อ่านไม่ได้ไม่ทำให้แท็บกระทบ TRcloud พัง แค่เก็บข้อความไว้เตือน */
      if (json.pre && Array.isArray(json.pre.stock)) {
        try {
          out.pre = trcParse({ v: json.v, at: json.at, stock: json.pre.stock, loss: json.pre.loss, cost: null, tabs: json.pre.tabs || {} });
          out.pre.cost = out.cost;
          if (out.cols.cost) out.pre.cols.cost = out.cols.cost;
        } catch (e) { out.preErr = e.message; }
      }
    }
    return out;
  }

  /**
   * เทียบยอดนับกับ TRcloud ราย SKU แล้วคิดการโอน
   *   o.lines   = ยอดสุดท้าย (loc sku long name final)   o.trc = trcParse   o.convert = tx-fifo convert (คู่ SKU แปลง)
   *   o.prices  = ราคาที่วางเองในแท็บรายงาน (ใช้เมื่อ TRcloud ไม่มีราคาทุน)
   *   o.date    = วันตัดยอด (yyyy-mm-dd)   o.ref = รหัสรอบ (ช่องออเดอร์)
   * ต่อ SKU: ต่าง WH-02 = นับ − TRcloud, ต่าง QA เหมือนกัน
   *   ขาดที่หนึ่ง เกินอีกที่ = ย้ายตรงระหว่าง WH-QA กับ WH-02 ก่อน (ไม่ผ่าน Loss)
   *   ที่เหลือ ขาด = โอนเข้า WH-Loss · เกิน = โอนออกจาก WH-Loss
   *   ยอด WH-Loss เดิมหักลบก่อน: โอนออกไม่เกินที่เคยหาย = เจอของที่เคยหาย ส่วนเกินนั้น = เกินเพิ่ม (Loss ติดลบ)
   *   โอนเข้าไม่เกินที่เคยเกิน (Loss ติดลบ) = หักกับที่เคยเกิน ส่วนเกินนั้น = หายเพิ่ม
   * SKU ที่นับได้แต่ TRcloud ไม่มีแถว ถ้าเป็น SKU แปลง (MASTER แปลงสินค้า) และ TRcloud มี SKU ตอนซื้อ นับรวมเข้า SKU ตอนซื้อ
   * รหัสมีตัวอักษรไทยและ TRcloud ไม่มี = ของใช้ภายใน ไม่เทียบ
   * @returns {{items: Array, rows: Array, internal: Array, tot: Object}} rows = แถวไฟล์ TRcloud (10 ช่องตาม TRC_HEAD)
   */
  function trcRecon(o) {
    o = o || {};
    var trc = o.trc || { stock: {}, loss: null, cost: null };
    var T = trc.stock || {}, L = trc.loss || {}, C = trc.cost || {}, P = o.prices || {};
    var buy = {};
    ((o.convert && o.convert.pairs) || []).forEach(function (p) { if (p[0] && p[1]) buy[norm(p[0])] = norm(p[1]); });
    var by = {}, order = [], internal = {}, intList = [];
    function slot(k, code, name) {
      if (!by[k]) { by[k] = { key: k, sku: T[k] ? T[k].sku : code, name: (T[k] && T[k].name) || name || '', c02: 0, cqa: 0, locs: {}, conv: {}, bk: 0, audN: 0, audD: 0, oddN: 0 }; order.push(k); }
      if (!by[k].name && name) by[k].name = name;
      return by[k];
    }
    (o.lines || []).forEach(function (l) {
      if (!(l.sku || l.long)) return;
      var q = l.final > 0 ? l.final : 0;
      var a = norm(l.long), b = norm(l.sku), k = '', from = '';
      if (a && T[a]) k = a;
      else if (b && T[b]) k = b;
      else if (a && buy[a] && T[buy[a]]) { k = buy[a]; from = l.long; }
      else if (b && buy[b] && T[buy[b]]) { k = buy[b]; from = l.sku; }
      else if (THAI.test(String(l.sku) + String(l.long))) {
        var ik = a || b;
        if (!internal[ik]) { internal[ik] = { sku: l.sku || l.long, long: l.long, name: l.name || '', qty: 0, locs: {} }; intList.push(internal[ik]); }
        internal[ik].qty = round3(internal[ik].qty + q);
        if (q) internal[ik].locs[up(l.loc)] = round3((internal[ik].locs[up(l.loc)] || 0) + q);
        return;
      } else k = a || b;
      var x = slot(k, l.long || l.sku, l.name);
      if (!x.short && b) x.short = b;
      if (from) x.conv[from] = 1;
      /* ไว้ให้แท็บตามหา diff: ยอดสมุดรวม SKU · แถวที่รอบ 1 บัญชีกับ INV จดไม่ตรงกัน · แถวสามค่าไม่ตรง */
      x.bk = round3(x.bk + (+l.book || 0));
      if (l.aud !== null && l.aud !== undefined && l.r1 !== null && l.r1 !== undefined && l.aud !== l.r1) { x.audN++; x.audD = round3(x.audD + l.aud - l.r1); }
      if (l.flag === FLAG.ODD) x.oddN++;
      if (!q) return;
      if (whOf(l.loc) === WH.QA) x.cqa = round3(x.cqa + q); else x.c02 = round3(x.c02 + q);
      x.locs[up(l.loc)] = round3((x.locs[up(l.loc)] || 0) + q);
    });
    Object.keys(T).forEach(function (k) { if (!by[k] && (T[k].main || T[k].qa)) slot(k, T[k].sku, T[k].name); });

    var lossBefore = 0;
    Object.keys(L).forEach(function (k) { lossBefore = round3(lossBefore + L[k]); });
    var tot = {
      skus: 0, adj: 0, wh: {}, move: 0, toLoss: 0, fromLoss: 0, found: 0, lossNew: 0, overNew: 0, back: 0,
      lossBefore: lossBefore, lossAfter: lossBefore, g: {}, value: { has: false, missing: 0, lossNew: 0, found: 0, overNew: 0, net: 0 },
      count: { main: 0, qa: 0 }, trc: { main: 0, qa: 0 }, internal: intList.length, conv: 0,
    };
    [WH.MAIN, WH.QA, WH.LOSS].forEach(function (w) { tot.wh[w] = { plus: 0, minus: 0 }; });
    var rows = [], date = o.date || '', ref = o.ref || '';
    function moveRows(x, from, to, q) {
      x.moves.push({ from: from, to: to, qty: q });
      rows.push([x.sku, date, '', q, '', '', ref, TRC_DEPT, from, '']);
      rows.push([x.sku, date, q, '', '', '', ref, TRC_DEPT, to, '']);
      tot.wh[from].minus = round3(tot.wh[from].minus + q);
      tot.wh[to].plus = round3(tot.wh[to].plus + q);
    }
    var items = order.map(function (k) { return by[k]; });
    items.sort(function (a, b) { return natCmp(a.sku, b.sku); });
    items.forEach(function (x) {
      var t = T[x.key];
      x.inTrc = !!t;
      x.t02 = t ? t.main : 0; x.tqa = t ? t.qa : 0;
      x.loss = L[x.key] || 0;
      x.moves = [];
      x.locs = Object.keys(x.locs).sort(locCmp).map(function (loc) { return { loc: loc, qty: x.locs[loc], wh: whOf(loc) }; });
      x.conv = Object.keys(x.conv);
      if (x.conv.length) tot.conv++;
      var d02 = round3(x.c02 - x.t02), dqa = round3(x.cqa - x.tqa);
      x.d02 = d02; x.dqa = dqa;
      if (d02 > 0 && dqa < 0) { var m1 = Math.min(d02, -dqa); moveRows(x, WH.QA, WH.MAIN, m1); tot.move = round3(tot.move + m1); d02 = round3(d02 - m1); dqa = round3(dqa + m1); }
      if (d02 < 0 && dqa > 0) { var m2 = Math.min(-d02, dqa); moveRows(x, WH.MAIN, WH.QA, m2); tot.move = round3(tot.move + m2); d02 = round3(d02 + m2); dqa = round3(dqa - m2); }
      if (d02 < 0) moveRows(x, WH.MAIN, WH.LOSS, -d02);
      if (dqa < 0) moveRows(x, WH.QA, WH.LOSS, -dqa);
      if (d02 > 0) moveRows(x, WH.LOSS, WH.MAIN, d02);
      if (dqa > 0) moveRows(x, WH.LOSS, WH.QA, dqa);
      var net = round3(-d02 - dqa);   // บวก = เข้า Loss (หาย) ลบ = ออกจาก Loss (เจอ)
      x.toLoss = net;
      x.lossAfter = round3(x.loss + net);
      x.found = net < 0 ? Math.min(-net, Math.max(0, x.loss)) : 0;
      x.overNew = net < 0 ? round3(-net - x.found) : 0;
      x.back = net > 0 ? Math.min(net, Math.max(0, -x.loss)) : 0;
      x.lossNew = net > 0 ? round3(net - x.back) : 0;
      x.group = !x.inTrc ? G3.NOTRC
        : !x.c02 && !x.cqa && (x.t02 || x.tqa) ? G3.ONLY
        : !x.moves.length ? G3.OK
        : !net ? G3.MOVE
        : net < 0 ? (x.found ? G3.FOUND : G3.OVER)
        : x.lossNew ? G3.LOSS : G3.BACK;
      var pr = C[x.key];
      if (pr === undefined) pr = P[x.key];
      if (pr === undefined && x.short) pr = P[x.short];
      x.price = typeof pr === 'number' && isFinite(pr) ? pr : null;
      tot.skus++;
      if (x.moves.length) tot.adj++;
      tot.g[x.group] = (tot.g[x.group] || 0) + 1;
      tot.count.main = round3(tot.count.main + x.c02); tot.count.qa = round3(tot.count.qa + x.cqa);
      tot.trc.main = round3(tot.trc.main + x.t02); tot.trc.qa = round3(tot.trc.qa + x.tqa);
      if (net > 0) tot.toLoss = round3(tot.toLoss + net);
      if (net < 0) tot.fromLoss = round3(tot.fromLoss - net);
      tot.found = round3(tot.found + x.found); tot.overNew = round3(tot.overNew + x.overNew);
      tot.back = round3(tot.back + x.back); tot.lossNew = round3(tot.lossNew + x.lossNew);
      tot.lossAfter = round3(tot.lossAfter + net);
      if (net) {
        if (x.price === null) tot.value.missing++;
        else {
          tot.value.has = true;
          var money = function (n) { return Math.round(n * x.price * 100) / 100; };
          tot.value.lossNew = round3(tot.value.lossNew + money(x.lossNew));
          tot.value.found = round3(tot.value.found + money(x.found));
          tot.value.overNew = round3(tot.value.overNew + money(x.overNew));
          tot.value.net = round3(tot.value.net + money(net));
        }
      }
    });
    intList.forEach(function (i) { i.locs = Object.keys(i.locs).sort(locCmp).map(function (loc) { return { loc: loc, qty: i.locs[loc] }; }); });
    return { items: items, rows: rows, internal: intList, tot: tot };
  }

  /* ── ตามหา diff: ทำไมยอดนับไม่ตรง TRcloud ──────────────────────────────────────────────
     ใช้ผลกระทบ TRcloud (trcRecon) ราย SKU: ต่าง = นับ − TRcloud (WH-02 + WH-QA)
     หัวหน้าใส่สาเหตุกับจำนวนที่อธิบายได้ทีละ SKU หลายสาเหตุได้ (เก็บในแท็บสาเหตุส่วนต่าง stocktake-api รุ่น 14)
       ฝั่ง TRcloud: เอกสารค้างลง / เบิก-ขายผิดรหัส / สลับสี-ไซซ์ = แก้เอกสารใน TRcloud ไม่ใช่ของหาย
       ฝั่งนับ: นับผิด = ยอดจริงต่างจากที่นับได้ (รอบปิดแล้ว ต้องแก้สมุดเองด้วย)
       อื่น ๆ = อธิบายได้ด้วยหมายเหตุ · หาย/เกินจริง = ยืนยันว่าต่างจริง ยังอยู่ในส่วนต่าง
     จำนวนที่ใส่ไม่เกินส่วนต่าง: อธิบายได้ก่อน แล้วยืนยันจริง ที่เหลือ = ยังไม่รู้สาเหตุ */
  var WHY_V = 14;
  var WHY = { DOC: 'เอกสารค้างลง TRcloud', CODE: 'เบิก/ขายผิดรหัส', SWAP: 'สลับสี/ไซซ์', COUNT: 'นับผิด', OTHER: 'อื่น ๆ', REAL: 'หาย/เกินจริง' };
  var WHY_LIST = [WHY.DOC, WHY.CODE, WHY.SWAP, WHY.COUNT, WHY.OTHER, WHY.REAL];
  /** ฝั่งที่ต้องแก้ของแต่ละสาเหตุ */
  var WHY_FIX = {};
  WHY_FIX[WHY.DOC] = 'ลงเอกสารที่ค้างใน TRcloud';
  WHY_FIX[WHY.CODE] = 'แก้เอกสารใน TRcloud ให้ตัดรหัสที่ถูก';
  WHY_FIX[WHY.SWAP] = 'แก้เอกสารใน TRcloud ให้ตัดสี/ไซซ์ที่ถูก';
  WHY_FIX[WHY.COUNT] = 'แก้ยอดนับ (และสมุด)';
  WHY_FIX[WHY.OTHER] = 'ตามหมายเหตุ';
  WHY_FIX[WHY.REAL] = 'ลง WH-Loss ตามจริง';

  /** ชื่อสินค้าเทียบคู่ขาย/แถม: ตัดคำว่าแถม และ (n pcs) */
  function whyName(name) {
    return String(name || '').toLowerCase().replace(/^\s*(แถม|reward)\s*-?\s*/, '').replace(/\(\s*\d+\s*pcs\s*\)/g, ' ').replace(/\s+/g, ' ').trim();
  }
  /** รุ่นสินค้า: ตัดไซซ์ (6FT) สี (สีเทา) วงเล็บ แล้วตัดท้ายหลังคำบอกชนิด (mattress, chair …) ไซซ์กับสีเดียวกันเป็นรุ่นเดียวกัน */
  var WHY_TYPE = /^(.*?\b(?:mattress cover|mattress|chair|topper|pillow|adjustable bed|bed frame|headboard|protector|comforter|duvet|sofa bed|bedding set|massager|massage gun|bed))\b/;
  function whyModel(name) {
    var s = whyName(name).replace(/\([^)]*\)/g, ' ').replace(/\b\d+(?:\.\d+)?\s*(?:ft|ฟุต)\b/g, ' ').replace(/สี\S*/g, ' ').replace(/\s+/g, ' ').trim();
    var m = s.match(WHY_TYPE);
    return m ? m[1] : s;
  }
  var isFree = function (sku) { return /^(FRE|REW)/.test(up(sku)); };

  /**
   * เบาะแสราย SKU จากผลกระทบ TRcloud (คิดเอง ไม่มีใครต้องกรอก)
   *   คู่ขาย/แถม สวนกัน (MASTER แปลงสินค้า หรือชื่อเดียวกัน) → เบิก/ขายผิดรหัส
   *   รุ่นเดียวกันต่างสี/ไซซ์ สวนกัน → สลับสี/ไซซ์
   *   สมุด (Transaction ณ ตัดยอด) ใกล้ยอดนับกว่า TRcloud → เอกสารค้างลง TRcloud
   *   รอบ 1 บัญชีกับ INV จดไม่ตรง / สามค่าไม่ตรง → นับผิด
   * convert = tx-fifo convert (คู่ SKU แปลง) ไม่มีก็ได้
   * @returns {Object} key → [{kind, qty, text}] qty = จำนวนที่เบาะแสนี้น่าจะอธิบายได้ (0 = แค่ให้ดู)
   */
  /** ยอด TRcloud ที่เทียบ (WH-02 + QA + WH-Loss ถ้าเลือก) กับยอดนับ ราย SKU · คลังที่ไม่เลือก หน้าเว็บตัดออกก่อนส่งเข้า trcRecon แล้ว */
  function whyTC(x, opt) {
    var t = round3(x.t02 + x.tqa + (opt && opt.loss ? x.loss || 0 : 0)), c = round3(x.c02 + x.cqa);
    return { t: t, c: c, d: round3(c - t) };
  }

  function whyClues(res, convert, opt) {
    var items = ((res && res.items) || []).filter(function (x) { return x.inTrc; });
    var by = {}, out = {};
    items.forEach(function (x) { x.d = whyTC(x, opt).d; by[x.key] = x; });
    var sg = function (n) { return (n > 0 ? '+' : '') + f3(n); };
    var name = function (x) { return x.sku; };
    function add(x, c) { (out[x.key] = out[x.key] || []).push(c); }
    /* คู่ขาย/แถม */
    var mate = {};
    function link(a, b) { if (a && b && a !== b) { (mate[a] = mate[a] || {})[b] = 1; (mate[b] = mate[b] || {})[a] = 1; } }
    ((convert && convert.pairs) || []).forEach(function (p) { if (p[0] && p[1] && by[norm(p[0])] && by[norm(p[1])]) link(norm(p[0]), norm(p[1])); });
    var byName = {};
    items.forEach(function (x) { if (!isFree(x.sku)) (byName[whyName(x.name)] = byName[whyName(x.name)] || []).push(x.key); });
    items.forEach(function (x) { if (isFree(x.sku)) (byName[whyName(x.name)] || []).forEach(function (k) { link(x.key, k); }); });
    items.forEach(function (x) {
      if (!x.d) return;
      var opp = Object.keys(mate[x.key] || {}).map(function (k) { return by[k]; }).filter(function (y) { return y && y.d && (y.d > 0) !== (x.d > 0); });
      if (!opp.length) return;
      var room = opp.reduce(function (s2, y) { return s2 + Math.abs(y.d); }, 0);
      add(x, { kind: WHY.CODE, qty: round3(Math.min(Math.abs(x.d), room)),
        text: (isFree(x.sku) ? 'คู่รหัสขาย ' : 'คู่รหัสแถม ') + opp.map(function (y) { return name(y) + ' ' + sg(y.d); }).join(', ') + ' (ต่างสวนกัน)' });
    });
    /* รุ่นเดียวกันต่างสี/ไซซ์ (ไม่รวมของแถม คู่แถมคิดข้างบนแล้ว) */
    var model = {};
    items.forEach(function (x) { if (!isFree(x.sku)) (model[whyModel(x.name)] = model[whyModel(x.name)] || []).push(x); });
    Object.keys(model).forEach(function (m) {
      var g = model[m];
      if (g.length < 2) return;
      g.forEach(function (x) {
        if (!x.d) return;
        var opp = g.filter(function (y) { return y !== x && y.d && (y.d > 0) !== (x.d > 0); });
        if (!opp.length) return;
        var room = opp.reduce(function (s2, y) { return s2 + Math.abs(y.d); }, 0);
        add(x, { kind: WHY.SWAP, qty: round3(Math.min(Math.abs(x.d), room)),
          text: 'รุ่นเดียวกัน ' + opp.slice(0, 4).map(function (y) { return name(y) + ' ' + sg(y.d); }).join(', ') + (opp.length > 4 ? ' …' : '') + ' (ต่างสวนกัน)' });
      });
    });
    items.forEach(function (x) {
      if (!x.d) return;
      var tc = whyTC(x, opt), t = tc.t, c = tc.c;
      /* สมุดกับ TRcloud ไม่ตรงกัน และสมุดใกล้ยอดนับกว่า = TRcloud น่าจะขาดเอกสาร */
      if (x.bk !== t && Math.abs(x.bk - c) < Math.abs(t - c)) {
        add(x, { kind: WHY.DOC, qty: round3(Math.min(Math.abs(x.d), Math.abs(x.bk - t))),
          text: 'สมุด ' + f3(x.bk) + ' ใกล้ยอดนับ ' + f3(c) + ' กว่า TRcloud ' + f3(t) });
      }
      if (x.audN || x.oddN) {
        var help = x.audD && (x.audD > 0) !== (x.d > 0) ? round3(Math.min(Math.abs(x.d), Math.abs(x.audD))) : 0;
        add(x, { kind: WHY.COUNT, qty: help,
          text: [x.audN ? 'รอบ 1 บัญชี≠INV ' + x.audN + ' แถว (บัญชี ' + sg(x.audD) + ')' : '', x.oddN ? 'สามค่าไม่ตรง ' + x.oddN + ' แถว' : ''].filter(Boolean).join(' · ') });
      }
    });
    Object.keys(out).forEach(function (k) { out[k].sort(function (a, b) { return b.qty - a.qty; }); });
    return out;
  }

  /**
   * รวมสาเหตุที่หัวหน้าใส่เข้ากับผลกระทบ TRcloud
   * list = [{uid, sku (คีย์ TRcloud), kind, qty, note, by, at}]
   * @returns {{items, tot}} items = SKU ใน TRcloud ที่ต่าง หรือมีสาเหตุ: d ส่วนต่าง, ex อธิบายได้, real ยืนยันจริง, left ยังไม่รู้,
   *   by {สาเหตุ: จำนวนที่ใช้}, rest ส่วนต่างที่เหลือหลังแก้ (มีเครื่องหมาย), over ใส่เกิน, list สาเหตุของ SKU
   *   tot: stockV มูลค่า TRcloud, before/after {skus, units, value (ไม่หักกัน), net (หักกัน)}, kinds, unknown, done, noPrice
   */
  function whyCalc(res, list, opt) {
    var mine = {};
    (list || []).forEach(function (w) { if (w && w.sku && WHY_LIST.indexOf(w.kind) >= 0 && +w.qty > 0) (mine[norm(w.sku)] = mine[norm(w.sku)] || []).push(w); });
    var zero = function () { return { skus: 0, units: 0, value: 0 }; };
    var tot = { stockV: 0, countV: 0, noPrice: 0, noPriceUnits: 0, before: { skus: 0, units: 0, value: 0, net: 0 }, after: { skus: 0, units: 0, value: 0, net: 0 },
      kinds: {}, unknown: zero(), done: 0, open: 0, over: 0, entries: 0 };
    WHY_LIST.forEach(function (k) { tot.kinds[k] = zero(); });
    var items = [];
    ((res && res.items) || []).forEach(function (x) {
      if (!x.inTrc) return;
      var tc = whyTC(x, opt), p = x.price, t = tc.t, c = tc.c, d = tc.d, ws = mine[x.key] || [];
      if (p !== null) { tot.stockV += t * p; tot.countV += c * p; }
      if (!d && !ws.length) return;
      var abs = Math.abs(d), sgn = d < 0 ? -1 : 1, room = abs, use = {}, ex = 0, real = 0, given = 0;
      WHY_LIST.forEach(function (k) { use[k] = 0; });
      /* อธิบายได้ก่อน (ตามลำดับที่ใส่) แล้วค่อยยืนยันจริง */
      ws.filter(function (w) { return w.kind !== WHY.REAL; }).concat(ws.filter(function (w) { return w.kind === WHY.REAL; })).forEach(function (w) {
        var q = round3(Math.min(room, +w.qty));
        given = round3(given + +w.qty);
        room = round3(room - q);
        use[w.kind] = round3(use[w.kind] + q);
        if (w.kind === WHY.REAL) real = round3(real + q); else ex = round3(ex + q);
      });
      var left = room, rest = round3(sgn * (abs - ex));
      var y = { key: x.key, sku: x.sku, name: x.name, price: p, t: t, c: c, d: d, ex: ex, real: real, left: left, rest: rest, by: use,
        over: round3(Math.max(0, given - abs)), list: ws, bk: x.bk, src: x };
      items.push(y);
      tot.entries += ws.length;
      if (y.over) tot.over++;
      if (!d) return;
      if (left) tot.open++; else tot.done++;
      var v = function (n) { return p === null ? 0 : n * p; };
      if (p === null) { tot.noPrice++; tot.noPriceUnits += abs; }
      tot.before.skus++; tot.before.units += abs; tot.before.value += v(abs); tot.before.net += v(d);
      if (rest) { tot.after.skus++; tot.after.units += Math.abs(rest); tot.after.value += v(Math.abs(rest)); tot.after.net += v(rest); }
      WHY_LIST.forEach(function (k) { if (use[k]) { tot.kinds[k].skus++; tot.kinds[k].units += use[k]; tot.kinds[k].value += v(use[k]); } });
      if (left) { tot.unknown.skus++; tot.unknown.units += left; tot.unknown.value += v(left); }
    });
    var r2 = function (o) { Object.keys(o).forEach(function (k) { if (typeof o[k] === 'number') o[k] = Math.round(o[k] * 100) / 100; }); };
    r2(tot); r2(tot.before); r2(tot.after); r2(tot.unknown);
    WHY_LIST.forEach(function (k) { r2(tot.kinds[k]); });
    tot.explained = { units: round3(tot.before.units - tot.after.units), value: Math.round((tot.before.value - tot.after.value) * 100) / 100 };
    return { items: items, tot: tot };
  }

  /**
   * สต๊อก TRcloud ที่ "ควรเป็น" หลังแก้ตามสาเหตุที่อธิบายได้ (ไม่รวมหาย/เกินจริง)
   * ส่งเข้า trcRecon อีกครั้ง = ไฟล์ลง WH-Loss เฉพาะส่วนต่างที่เหลือ (ใช้หลังลงเอกสารที่ค้างใน TRcloud ครบ)
   * ขยับคลังที่ต่างมากกว่า (WH-02 หรือ WH-QA)
   */
  function whyTrc(trc, why) {
    var T = (trc && trc.stock) || {}, S2 = {};
    Object.keys(T).forEach(function (k) { S2[k] = Object.assign({}, T[k]); });
    ((why && why.items) || []).forEach(function (y) {
      if (!y.ex || !S2[y.key]) return;
      var x = y.src, shift = round3((y.d < 0 ? -1 : 1) * y.ex);
      var qa = Math.abs(x.cqa - x.tqa) > Math.abs(x.c02 - x.t02);
      if (qa) S2[y.key].qa = round3(S2[y.key].qa + shift); else S2[y.key].main = round3(S2[y.key].main + shift);
    });
    return Object.assign({}, trc, { stock: S2 });
  }

  /**
   * Excel ตามหา diff: สาเหตุ (หนึ่งแถวต่อสาเหตุที่ใส่) · ราย SKU · สรุป
   * why = whyCalc · clues = whyClues · meta = {id, name, cutoff, trcAt, approvedBy}
   */
  function whyBook(why, clues, meta) {
    var m = meta || {}, w = why || { items: [], tot: {} }, t = w.tot || {}, C = clues || {};
    var money = function (n, p) { return p === null || p === undefined ? '' : Math.round(n * p * 100) / 100; };
    var a1 = [['SKU', 'ชื่อสินค้า', 'ส่วนต่าง (นับ − TRcloud)', 'สาเหตุ', 'ต้องแก้ที่', 'จำนวน', 'ราคาทุน', 'มูลค่า', 'หมายเหตุ / เลขเอกสาร', 'โดย', 'เมื่อ']];
    w.items.forEach(function (y) {
      y.list.forEach(function (e) {
        a1.push([y.sku, y.name, y.d, e.kind, WHY_FIX[e.kind] || '', +e.qty, y.price === null ? '' : y.price, money(+e.qty, y.price), e.note || '', e.by || '', e.at ? thaiTime(e.at).s : '']);
      });
    });
    var a2 = [['SKU', 'ชื่อสินค้า', 'TRcloud', 'นับได้', 'สมุด ณ ตัดยอด', 'ส่วนต่าง', 'ราคาทุน', 'มูลค่าส่วนต่าง'].concat(WHY_LIST).concat(['ยังไม่รู้สาเหตุ', 'ส่วนต่างที่เหลือหลังแก้', 'มูลค่าที่เหลือ', 'ใส่เกินส่วนต่าง', 'เบาะแส'])];
    w.items.slice().sort(function (a, b) { return Math.abs(b.d) * (b.price || 0) - Math.abs(a.d) * (a.price || 0); }).forEach(function (y) {
      a2.push([y.sku, y.name, y.t, y.c, y.bk, y.d, y.price === null ? '' : y.price, money(y.d, y.price)]
        .concat(WHY_LIST.map(function (k) { return y.by[k] || ''; }))
        .concat([y.left || '', y.rest, money(y.rest, y.price), y.over || '', (C[y.key] || []).map(function (c) { return c.kind + ': ' + c.text; }).join(' | ')]));
    });
    var pct = function (v) { return t.stockV ? Math.round(v / t.stockV * 10000) / 100 + '%' : ''; };
    var a3 = [['หัวข้อ', 'ค่า'],
      ['รหัสรอบ', m.id || ''], ['ชื่อรอบ', m.name || ''], ['เวลาตัดยอด', m.cutoff || ''], ['อนุมัติยอดนับ', m.approvedBy || 'ยังไม่อนุมัติ'],
      ['สต๊อก TRcloud โหลดเมื่อ', m.trcAt || ''], ['ยอด TRcloud ที่เทียบ', m.base || 'ยอดปัจจุบัน (แท็บ Stock)'], ['คลังที่เทียบ', m.whs || 'WH-02 + QA'], ['มูลค่าสต๊อกตาม TRcloud (ราคาทุน)', Math.round(t.stockV)],
      ['ส่วนต่างก่อนตามหา: SKU', t.before.skus], ['ส่วนต่างก่อนตามหา: ชิ้น (ขาด+เกิน)', t.before.units], ['ส่วนต่างก่อนตามหา: มูลค่า (ขาด+เกิน)', t.before.value],
      ['ส่วนต่างก่อนตามหา: % ของสต๊อก', pct(t.before.value)], ['ส่วนต่างก่อนตามหา: มูลค่าสุทธิ (นับ − TRcloud)', t.before.net]]
      .concat(WHY_LIST.map(function (k) { var x = t.kinds[k]; return [k + ' (' + WHY_FIX[k] + ')', x.skus + ' SKU · ' + x.units + ' ชิ้น · ' + x.value + ' บาท']; }))
      .concat([['ยังไม่รู้สาเหตุ', t.unknown.skus + ' SKU · ' + t.unknown.units + ' ชิ้น · ' + t.unknown.value + ' บาท'],
        ['ส่วนต่างหลังแก้: ชิ้น (ขาด+เกิน)', t.after.units], ['ส่วนต่างหลังแก้: มูลค่า (ขาด+เกิน)', t.after.value], ['ส่วนต่างหลังแก้: % ของสต๊อก', pct(t.after.value)],
        ['ส่วนต่างหลังแก้: มูลค่าสุทธิ', t.after.net], ['SKU ที่ต่างแต่ไม่มีราคาทุน (ไม่รวมในมูลค่า)', t.noPrice],
        ['หมายเหตุ', 'ส่วนต่างหลังแก้ = หาย/เกินจริง + ยังไม่รู้สาเหตุ · สาเหตุฝั่ง TRcloud ต้องลงเอกสารใน TRcloud เอง · นับผิด ต้องแก้สมุดเองด้วย (รอบปิดแล้ว) · แอปไม่แก้ TRcloud หรือสมุด']]);
    return [
      { name: 'สาเหตุ', aoa: a1, cols: [16, 34, 12, 20, 30, 8, 10, 12, 40, 16, 18] },
      { name: 'ราย SKU', aoa: a2, cols: [16, 34, 9, 9, 10, 9, 10, 12].concat(WHY_LIST.map(function () { return 10; })).concat([10, 11, 12, 9, 60]) },
      { name: 'สรุป', aoa: a3, cols: [44, 60] },
    ];
  }

  /**
   * ไฟล์ Excel ลง TRcloud สี่ชีต: TRcloud (แบบเดียวกับหน้าเช็คตัดสต๊อก ลงได้ทันที) · เทียบราย SKU · ของใช้ภายใน · สรุป
   * res = trcRecon   meta = {id, name, date, cutoff, approvedBy, approvedAt, trcAt, tabs, noLoss}
   */
  function trcBook(res, meta) {
    var m = meta || {}, r = res || { items: [], rows: [], internal: [], tot: {} }, t = r.tot || {};
    var V = t.value && t.value.has;
    var a1 = [TRC_HEAD.slice()].concat(r.rows);
    var head2 = ['SKU', 'ชื่อสินค้า', 'นับ WH-02', 'TRcloud WH-02', 'ปรับ WH-02', 'นับ WH-QA', 'TRcloud WH-QA', 'ปรับ WH-QA',
      'WH-Loss เดิม', 'เข้า(+)/ออก(−) WH-Loss', 'WH-Loss หลังปรับ', 'เจอของที่เคยหาย', 'หายเพิ่ม', 'เกินเพิ่ม', 'หักกับที่เคยเกิน', 'กลุ่ม', 'ราคาทุน', 'มูลค่าเข้า Loss', 'Location ที่นับ', 'หมายเหตุ'];
    var a2 = [head2].concat(r.items.map(function (x) {
      var adj = function (w) { return round3(x.moves.reduce(function (s, mv) { return s + (mv.to === w ? mv.qty : 0) - (mv.from === w ? mv.qty : 0); }, 0)); };
      var note = [];
      if (x.conv.length) note.push('นับเป็น ' + x.conv.join(', ') + ' (SKU แปลง) รวมเข้า SKU ตอนซื้อ');
      if (!x.inTrc) note.push('ไม่มีในไฟล์ TRcloud เช็ครหัสก่อนลง');
      return [x.sku, x.name, x.c02, x.t02, adj(WH.MAIN), x.cqa, x.tqa, adj(WH.QA), x.loss, x.toLoss, x.lossAfter,
        x.found, x.lossNew, x.overNew, x.back, x.group, x.price === null ? '' : x.price,
        x.price === null || !x.toLoss ? '' : Math.round(x.toLoss * x.price * 100) / 100,
        x.locs.map(function (l) { return l.loc + ' ' + l.qty; }).join(', '), note.join(' · ')];
    }));
    var a3 = [['SKU', 'SKU เต็ม', 'ชื่อสินค้า', 'นับได้', 'Location']].concat(r.internal.map(function (i) {
      return [i.sku, i.long, i.name, i.qty, i.locs.map(function (l) { return l.loc + ' ' + l.qty; }).join(', ')];
    }));
    var cell = function (v) { return v === null || v === undefined ? '' : v; };
    var wh = t.wh || {};
    var w = function (k) { var x = wh[k] || { plus: 0, minus: 0 }; return '+' + x.plus + ' / −' + x.minus; };
    var a4 = [['หัวข้อ', 'ค่า'],
      ['รหัสรอบ (ช่องออเดอร์)', cell(m.id)], ['ชื่อรอบ', cell(m.name)], ['วันที่ในไฟล์ (วันตัดยอด)', cell(m.date)], ['เวลาตัดยอด', cell(m.cutoff)],
      ['อนุมัติโดย', m.approvedBy || 'ยังไม่อนุมัติ (ร่าง ห้ามลง TRcloud)'], ['อนุมัติเมื่อ', cell(m.approvedAt)],
      ['สต๊อก TRcloud โหลดเมื่อ', cell(m.trcAt)], ['แท็บที่อ่าน', [m.tabs && m.tabs.stock, m.tabs && m.tabs.loss, m.tabs && m.tabs.cost].filter(Boolean).join(' · ')],
      ['SKU ที่เทียบ', cell(t.skus)], ['SKU ที่ต้องปรับ', cell(t.adj)], ['แถวในไฟล์ TRcloud', r.rows.length],
      ['นับได้ WH-02 / TRcloud WH-02', cell(t.count && t.count.main) + ' / ' + cell(t.trc && t.trc.main)],
      ['นับได้ WH-QA / TRcloud WH-QA', cell(t.count && t.count.qa) + ' / ' + cell(t.trc && t.trc.qa)],
      ['WH-02 เพิ่ม / ลด', w(WH.MAIN)], ['WH-QA เพิ่ม / ลด', w(WH.QA)], ['WH-Loss เพิ่ม / ลด', w(WH.LOSS)],
      ['ย้ายตรง QA ↔ WH-02', cell(t.move)],
      ['WH-Loss เดิม (ทุก SKU)', m.noLoss ? 'ไม่มีแท็บ WH-Loss (ถือเป็น 0)' : cell(t.lossBefore)], ['WH-Loss หลังปรับ', cell(t.lossAfter)],
      ['เจอของที่เคยหาย (ออกจาก Loss)', cell(t.found)], ['หายเพิ่ม (เข้า Loss)', cell(t.lossNew)],
      ['เกินเพิ่ม (Loss ติดลบ)', cell(t.overNew)], ['หักกับที่เคยเกิน', cell(t.back)]]
      .concat(V ? [['มูลค่าหายเพิ่ม', t.value.lossNew], ['มูลค่าเจอของที่เคยหาย', t.value.found], ['มูลค่าเกินเพิ่ม', t.value.overNew],
        ['มูลค่าสุทธิเข้า Loss', t.value.net], ['SKU ที่ต่างแต่ไม่มีราคาทุน', t.value.missing]] : [['มูลค่า', 'ไม่มีราคาทุน (แท็บ ราคาทุน ในชีตสต๊อก)']])
      .concat([['ของใช้ภายใน (ไม่เทียบ)', cell(t.internal)],
        ['หมายเหตุ', 'แอปไม่ได้แก้ TRcloud — ลงเองจากชีต TRcloud · Location QA, IQA = WH-QA ที่เหลือ (รวม RIB) = WH-02']]);
    return [
      { name: 'TRcloud', aoa: a1, cols: [16, 12, 16, 14, 6, 6, 14, 8, 12, 14] },
      { name: 'เทียบราย SKU', aoa: a2, cols: [16, 30, 9, 11, 9, 9, 11, 9, 10, 12, 11, 11, 9, 9, 11, 16, 9, 11, 30, 40] },
      { name: 'ของใช้ภายใน', aoa: a3, cols: [14, 16, 30, 8, 40] },
      { name: 'สรุป', aoa: a4, cols: [30, 60] },
    ];
  }

  /**
   * แถวผลสรุปตอนปิดรอบ (16 ช่อง แบบเดียวกับ summaryRows ส่ง st-close)
   * [Location, SKU, SKU เต็ม, ชื่อ, LOT, PO, สมุด, Inventory, Audit, รอบ 2, ยอดสุดท้าย, ต่าง, กลุ่ม, เหตุผล, ทีม, คนนับ]
   */
  function closeRows(fin, teamName) {
    var T = teamName || {};
    return (fin || []).map(function (l) {
      var r3 = l.r3 !== null && l.r3 !== undefined;
      var note = 'ยอดจาก' + l.src + (l.flag ? ' · ' + l.flag : '') + (l.src === SRC.EDIT ? ' · ระบบคิดได้ ' + f3(l.auto) : '')
        + (r3 && l.src !== SRC.R3 ? ' · รอบ 3 นับได้ ' + f3(l.r3) : '') + (l.note ? ' · ' + l.note : '');
      var who = (l.who3 && l.who3.length ? 'รอบ 3: ' + l.who3.join(', ') + ' · ' : '') + (l.who2 && l.who2.length ? 'รอบ 2: ' + l.who2.join(', ') + ' · ' : '') + (l.who && l.who.length ? 'รอบ 1: ' + l.who.join(', ') : '');
      var tid = l.team3 || l.team2 || l.team || '';
      var team = T[tid] || tid;
      return [l.loc, l.sku, l.long, l.name, l.lot, l.po, l.book, l.r1 === null ? '' : l.r1, l.aud === null || l.aud === undefined ? '' : l.aud,
        l.r2 === null ? '' : l.r2, l.final, l.adj, l.group, note, team, who];
    });
  }

  function numCell(v) { return typeof v === 'number' && isFinite(v) ? v : (v === '' || v === null || v === undefined ? 0 : Number(v) || 0); }

  /**
   * จับคู่ปรับเพิ่ม-ปรับลดที่ลงสมุดเป็นรายการเดียวได้ แทนการปรับยอดสองบรรทัด
   *   แก้ LOT/PO = โลเดียวกัน SKU เดียวกัน ลดใน LOT/PO หนึ่ง เพิ่มในอีก LOT/PO
   *   ย้ายโล    = SKU LOT PO เดียวกัน ลดที่โลหนึ่ง เพิ่มอีกโล (แถวเดียวกันก่อน แล้วโซนเดียวกัน แล้วที่ไหนก็ได้)
   *   PO เทียบด้วยเลขหลัก: -01 กับไม่มีเลขต่อท้ายคือ PO เดียวกัน ไม่ใช่แก้ PO
   * rows = แถว 16 ช่องที่ปรับ (ช่องที่ 12 ≠ 0)
   */
  function pairAdjust(rows) {
    var items = (rows || []).map(function (r) {
      var p = parseLoc(r[0]);
      return { loc: up(r[0]), sku: r[1], long: r[2], name: r[3], k: norm(r[2] || r[1]), lot: String(r[4] == null ? '' : r[4]), po: String(r[5] == null ? '' : r[5]),
        left: Math.abs(numCell(r[11])), neg: numCell(r[11]) < 0, row: p.group, zone: p.zone };
    }).filter(function (i) { return i.left > 0; });
    var negs = items.filter(function (i) { return i.neg; }), poss = items.filter(function (i) { return !i.neg; });
    var out = [];
    function take(n, x, type) {
      var q = round3(Math.min(n.left, x.left));
      if (!(q > 0)) return;
      n.left = round3(n.left - q); x.left = round3(x.left - q);
      out.push([type, n.loc, x.loc, n.sku, n.long, n.name, n.lot, n.po, x.lot, x.po, q]);
    }
    negs.forEach(function (n) {
      poss.forEach(function (x) {
        if (n.left > 0 && x.loc === n.loc && x.k === n.k && (norm(x.lot) !== norm(n.lot) || poKey(x.po) !== poKey(n.po))) take(n, x, 'แก้ LOT/PO');
      });
    });
    [function (n, x) { return x.row === n.row; }, function (n, x) { return x.zone === n.zone; }, function () { return true; }].forEach(function (near) {
      negs.forEach(function (n) {
        poss.forEach(function (x) {
          if (n.left > 0 && x.loc !== n.loc && x.k === n.k && norm(x.lot) === norm(n.lot) && poKey(x.po) === poKey(n.po) && near(n, x)) take(n, x, 'ย้ายโล');
        });
      });
    });
    return out;
  }

  /* ── แก้หลังปิดรอบ (สคริปต์รุ่น 15) ─────────────────────────────────────
   * fixes จาก st-head = [[เมื่อ, โดย, รายการ (โล|SKU|LOT|PO), ค่าเดิม, ค่าใหม่, เหตุผล, เพิ่มแถว 1/0]] เก่า → ใหม่
   * แถวที่เพิ่มหลังปิด ค่าเดิม = (ไม่มีแถว) ถือเป็น 0 */
  var FIX_V = 15;
  var FIX_NONE = '(ไม่มีแถว)';

  /** รหัสแถวผลสรุป ตรงกับ fixKey_ ในสคริปต์: Location|SKU|LOT|PO (SKU ว่างใช้ SKU เต็ม) */
  function fixKey(l) { return [l.loc, l.sku || l.long, l.lot === null || l.lot === undefined ? '' : l.lot, l.po === null || l.po === undefined ? '' : l.po].join('|'); }

  /** รหัสแถว → [{at, by, before, after, reason, add}] เก่า → ใหม่ */
  function fixMap(fixes) {
    var out = {};
    (fixes || []).forEach(function (x) {
      if (!Array.isArray(x)) return;
      (out[x[2]] = out[x[2]] || []).push({ at: x[0], by: x[1], before: x[3], after: x[4], reason: x[5], add: !!x[6] });
    });
    return out;
  }

  /** ยอดที่อนุมัติตอนปิดรอบ (ก่อนแก้หลังปิดครั้งแรก) */
  function fixOrig(list) {
    var b = list && list.length ? list[0].before : '';
    return b === FIX_NONE || b === '' ? 0 : numCell(b);
  }

  /**
   * แถวปรับยอดเฉพาะที่แก้หลังปิดรอบ (16 ช่องแบบผลสรุป) ใช้เมื่อลงไฟล์ปรับยอดชุดแรกไปแล้ว
   * ช่องสมุด = ยอดที่อนุมัติเดิม · ยอดสุดท้าย = ยอดตอนนี้ · ต่าง = ต้องลงเพิ่ม/ลดจากที่ลงไปแล้ว
   */
  function fixDelta(sum, fixes) {
    var m = fixMap(fixes), out = [];
    (sum || []).forEach(function (r) {
      var key = fixKey({ loc: r[0], sku: r[1], long: r[2], lot: r[4], po: r[5] });
      var list = m[key];
      if (!list) return;
      var orig = fixOrig(list), cur = numCell(r[10]), d = round3(cur - orig);
      if (!d) return;
      out.push([r[0], r[1], r[2], r[3], r[4], r[5], orig, r[7], r[8], r[9], cur, d, list[0].add ? 'เพิ่มหลังปิด' : 'แก้หลังปิด',
        list.map(function (x) { return (x.before === FIX_NONE ? 'เพิ่มแถว ' : x.before + '→') + x.after + ': ' + x.reason + ' (' + x.by + ' ' + x.at + ')'; }).join(' · '), r[14], r[15]]);
    });
    return out;
  }

  /** ไฟล์ Excel เฉพาะที่แก้หลังปิดรอบ: ปรับยอด · จับคู่ · สรุป (หน้าตาเดียวกับไฟล์ปรับยอด) + ประวัติแก้ทุกครั้ง */
  function fixBook(sum, fixes, meta) {
    var rows = fixDelta(sum, fixes);
    var book = adjustBook(rows, meta);
    book[0].aoa[0][6] = 'ยอดที่อนุมัติเดิม';
    book[0].aoa[0][7] = 'ยอดใหม่';
    book[0].name = 'ปรับเพิ่มจากที่ลงแล้ว';
    var a3 = book[2].aoa;
    a3.splice(1, 0, ['ไฟล์นี้', 'เฉพาะแถวที่แก้หลังปิดรอบ — ใช้เมื่อลงไฟล์ปรับยอดชุดแรก (ตอนอนุมัติ) ไปแล้ว ลงเพิ่มเฉพาะตัวเลขในชีตแรก']);
    a3.forEach(function (x) {
      if (x[0] === 'ยอดในสมุดรวม') x[0] = 'ยอดที่อนุมัติเดิมรวม';
      if (x[0] === 'ยอดนับสุดท้ายรวม') x[0] = 'ยอดใหม่รวม';
    });
    var h = [['แก้เมื่อ', 'โดย', 'Location', 'SKU', 'LOT', 'PO', 'ทำอะไร', 'ค่าเดิม', 'ค่าใหม่', 'เหตุผล']];
    (fixes || []).forEach(function (x) {
      var k = String(x[2]).split('|');
      h.push([x[0], x[1], k[0], k[1], k[2], k[3], x[6] ? 'เพิ่มแถว' : 'แก้ยอด', x[3] === FIX_NONE ? '' : numCell(x[3]), numCell(x[4]), x[5]]);
    });
    book.splice(2, 0, { name: 'ประวัติแก้หลังปิด', aoa: h, cols: [18, 14, 12, 14, 8, 13, 9, 9, 9, 50] });
    return book;
  }

  /**
   * ไฟล์ Excel ปรับยอด สามชีต: ปรับยอด · จับคู่ย้ายโล/แก้ LOT · สรุป
   * rows = แถว 16 ช่อง (closeRows ก่อนปิด หรือแท็บผลสรุปที่เก็บตอนปิด) meta = ข้อมูลรอบ
   * @returns {Array<{name, aoa, cols}>} หน้าเว็บแปลงเป็นไฟล์ด้วยตัวสร้าง Excel อีกที
   * แอปไม่แก้สมุด คนลงสมุดใช้ไฟล์นี้ลงปรับยอดเอง
   */
  function adjustBook(rows, meta) {
    var m = meta || {};
    var all = rows || [];
    var adj = all.filter(function (r) { return numCell(r[11]) !== 0; });
    var cell = function (v) { return v === null || v === undefined ? '' : v; };
    var a1 = [['Location', 'SKU', 'SKU เต็ม', 'ชื่อสินค้า', 'LOT', 'PO', 'ยอดในสมุด', 'ยอดนับสุดท้าย', 'ปรับ', 'ปรับเพิ่ม/ลด', 'รอบ 1', 'บัญชี', 'รอบ 2', 'กลุ่ม', 'หมายเหตุ']];
    adj.forEach(function (r) {
      var d = numCell(r[11]);
      a1.push([r[0], r[1], r[2], r[3], cell(r[4]), cell(r[5]), numCell(r[6]), numCell(r[10]), d, d > 0 ? 'ปรับเพิ่ม' : 'ปรับลด', cell(r[7]), cell(r[8]), cell(r[9]), cell(r[12]), cell(r[13])]);
    });
    var pairs = pairAdjust(adj);
    var a2 = [['ลงสมุดเป็น', 'จาก Location', 'ไป Location', 'SKU', 'SKU เต็ม', 'ชื่อสินค้า', 'LOT เดิม', 'PO เดิม', 'LOT ใหม่', 'PO ใหม่', 'จำนวน']].concat(pairs);
    var sum = function (f) { return round3(all.reduce(function (s, r) { return s + f(r); }, 0)); };
    var plus = sum(function (r) { return Math.max(0, numCell(r[11])); });
    var minus = sum(function (r) { return Math.max(0, -numCell(r[11])); });
    var a3 = [['หัวข้อ', 'ค่า'],
      ['รหัสรอบ', cell(m.id)], ['ชื่อรอบ', cell(m.name)], ['วันที่นับ', cell(m.date)], ['เวลาตัดยอด', cell(m.cutoff)],
      ['อนุมัติโดย', m.approvedBy || 'ยังไม่อนุมัติ (ร่าง)'], ['อนุมัติเมื่อ', cell(m.approvedAt)],
      ['รายการทั้งหมด', all.length], ['รายการที่ต้องปรับ', adj.length],
      ['ยอดในสมุดรวม', sum(function (r) { return numCell(r[6]); })], ['ยอดนับสุดท้ายรวม', sum(function (r) { return numCell(r[10]); })],
      ['ปรับเพิ่มรวม', plus], ['ปรับลดรวม', minus], ['สุทธิ', round3(plus - minus)],
      ['จับคู่ย้ายโล', pairs.filter(function (p) { return p[0] === 'ย้ายโล'; }).length],
      ['จับคู่แก้ LOT/PO', pairs.filter(function (p) { return p[0] === 'แก้ LOT/PO'; }).length],
      ['หมายเหตุ', 'แอปไม่ได้แก้สมุด Transaction — ลงปรับยอดในสมุดตามชีตปรับยอด (คู่ที่ลงเป็นย้ายโล/แก้ LOT ได้อยู่ในชีตจับคู่)']];
    return [
      { name: 'ปรับยอด', aoa: a1, cols: [12, 14, 20, 32, 8, 13, 10, 12, 8, 11, 8, 8, 8, 12, 50] },
      { name: 'จับคู่ย้ายโล-แก้ LOT', aoa: a2, cols: [11, 12, 12, 14, 20, 32, 8, 13, 8, 13, 8] },
      { name: 'สรุป', aoa: a3, cols: [20, 60] },
    ];
  }

  window.WmsStocktake = {
    ZONES: ZONES, OTHER: OTHER, SKIP: SKIP, AUDIT_MIN: AUDIT_MIN, G: G, GROUPS: GROUPS, kindName: kindName,
    LOOK_V: LOOK_V, LOOK: LOOK, lookLink: lookLink, parseLookLink: parseLookLink, lookIndex: lookIndex, lookFind: lookFind, lookSheet: lookSheet,
    READY: READY, readyCheck: readyCheck, readySheet: readySheet,
    analyze: analyze, suspects: suspects, summaryRows: summaryRows, qtyTypo: qtyTypo, similarCode: similarCode,
    R2: R2, R2_MULTI: R2_MULTI, R2_MUST: R2_MUST, r2Must: r2Must, SRC: SRC, FLAG: FLAG, r2Opts: r2Opts, cutKey: cutKey,
    SKU_V: SKU_V, skuTag: skuTag, skuScope: skuScope, whyPlain: whyPlain, carryRows: carryRows,
    NOTE_V: NOTE_V, NOTE_MAX: NOTE_MAX, cNote: cNote, notesLive: notesLive, notesSheet: notesSheet,
    KEEP_V: KEEP_V, day2Split: day2Split,
    API_V: API_V, oldScript: oldScript, pileWarn: pileWarn, plan2: plan2, planRows: planRows, progress2: progress2,
    R3: R3, R3_V: R3_V, HLOG_V: HLOG_V, r3Opts: r3Opts, plan3: plan3, progressN: progressN, planItem: planItem, curPass: curPass, topPass: topPass,
    finalLines: finalLines, closeCheck: closeCheck, finalTotals: finalTotals, closeReport: closeReport, parsePrices: parsePrices, workMs: workMs, closeRows: closeRows, pairAdjust: pairAdjust, adjustBook: adjustBook,
    FIX_V: FIX_V, FIX_NONE: FIX_NONE, fixKey: fixKey, fixMap: fixMap, fixOrig: fixOrig, fixDelta: fixDelta, fixBook: fixBook,
    OPEN_HEAD: OPEN_HEAD, EST_NOTE: EST_NOTE, openingRows: openingRows, openingCheck: openingCheck, openingBook: openingBook, sheetNum: sheetNum,
    WH: WH, G3: G3, TRC_HEAD: TRC_HEAD, whOf: whOf, trcParse: trcParse, trcRecon: trcRecon, trcBook: trcBook,
    WHY_V: WHY_V, WHY: WHY, WHY_LIST: WHY_LIST, WHY_FIX: WHY_FIX, whyModel: whyModel, whyClues: whyClues, whyCalc: whyCalc, whyTrc: whyTrc, whyBook: whyBook, grBook: grBook, countLabel: countLabel, grText: grText, unknownCode: unknownCode,
    up: up, norm: norm, poKey: poKey, poBase: poBase, poMerge: poMerge, poFind: poFind,
    parseLoc: parseLoc, isRealLoc: isRealLoc, natCmp: natCmp, locCmp: locCmp, groupCmp: groupCmp, zoneOfGroup: zoneOfGroup,
    HI_TAG: HI_TAG, HI_DEF: HI_DEF, isHiGroup: isHiGroup, baseGroup: baseGroup, groupOf: groupOf, hiOf: hiOf, grouper: grouper, liftTeams: liftTeams,
    baseline: baseline, ledgerCheck: ledgerCheck, LEDGER: LEDGER, deviceWatch: deviceWatch, locations: locations, parseLocList: parseLocList, groups: groups, autoSplit: autoSplit,
    fromRow: fromRow, effective: effective, atLoc: atLoc, history: history, historyText: historyText, historySheet: historySheet, thaiTime: thaiTime, uid: uid, deviceId: deviceId,
    batch: batch, ack: ack, merge: merge,
    teamsOf: teamsOf, teamLocs: teamLocs, pairOf: pairOf, locCheck: locCheck, scanSku: scanSku, progress: progress,
    skuSearch: skuSearch, skuExact: skuExact, poSearch: poSearch, formDirty: formDirty, dupPile: dupPile,
    qtyOf: qtyOf, poChoices: poChoices, lotChoices: lotChoices,
    movesAfter: movesAfter, countLink: countLink, parseLink: parseLink,
    day2Of: day2Of, day2Test: day2Test, day2Wait: day2Wait, day2Plan: day2Plan, day1Open: day1Open, openLocs: openLocs, voidMoved: voidMoved, day2Moved: day2Moved, countedAt: countedAt,
    CTRL: CTRL, control: control, cellPos: cellPos, spanText: spanText,
  };
})();
