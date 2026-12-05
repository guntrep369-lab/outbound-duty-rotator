/**
 * @file wms-settings.js — ค่าที่ตั้งครั้งเดียวแล้วทั้งระบบใช้ร่วมกัน
 *
 * ก่อนหน้านี้ค่าพวกนี้อยู่ในหน้าที่บังเอิญเป็นคนใช้มันคนแรก: Apps Script URL อยู่
 * ในแท็บเทียบ Order, โลโก้บริษัทอยู่ในหน้าใบนำส่งสินค้า พอมีหน้าที่สองที่ต้องใช้
 * ค่าเดียวกัน ทางเลือกมีแค่ประกาศคีย์ซ้ำหรือ import ข้ามโมดูล ทั้งสองทางแย่
 *
 * ไฟล์นี้เป็นเจ้าของชื่อคีย์ทั้งหมดแต่ผู้เดียว หน้าไหนอยากอ่านหรือเขียนก็ผ่านตรงนี้
 *
 * คีย์สองตัวแรกขึ้นต้นด้วย orderapp_ ไม่ใช่ wms: เพราะตั้งไว้ตั้งแต่ก่อนระบบรวมเป็น
 * WMS — เปลี่ยนชื่อตอนนี้เท่ากับล้าง URL ที่ทุกเครื่องตั้งไว้แล้วโดยไม่ได้อะไรกลับมา
 *
 * โหลดเป็น classic script เปิดเป็น window.WmsSettings
 */
(function () {
  'use strict';

  var KEYS = {
    orderUrl: 'orderapp_order_gas_url',
    stockUrl: 'orderapp_gas_url',
    logo:     'wms:transport:logo',
    transportUrl:   'wms:transport:url',
    transportToken: 'wms:transport:token',
    rosterUrl:      'wms:roster:url',
    rosterToken:    'wms:roster:token',
    txUrl:          'wms:tx:url',
    cutUrl:         'wms:cut:url',
    stUrl:          'wms:st:url',
    stToken:        'wms:st:token',
    bookUrl:        'wms:book:url',
    shareUrl:       'wms:fire:share-url',
    me:             'wms:me',
  };

  function read(key) {
    try { return localStorage.getItem(key) || ''; } catch (e) { return ''; }
  }

  /**
   * @returns {boolean} เขียนสำเร็จไหม — โหมดส่วนตัวหรือพื้นที่เต็มจะเขียนไม่ได้
   * และผู้เรียกต้องบอกผู้ใช้เอง ไม่ใช่ล้มเงียบแล้วให้ค่าหายตอนรีเฟรช
   */
  function write(key, value) {
    try {
      var v = String(value == null ? '' : value).trim();
      if (v) localStorage.setItem(key, v);
      else localStorage.removeItem(key);
      return true;
    } catch (e) {
      return false;
    }
  }

  /*
   * หน้าเข้าระบบเดิม (wms-gate) เอาออกแล้วเมื่อ ธ.ค. 2026 — "บันทึกโดย" มาจากช่อง ชื่อคุณ แทน
   * เครื่องที่เคยเข้าระบบแต่ไม่เคยกรอกชื่อคุณ ยกชื่อที่เข้าระบบไว้ (wms:session) มาใส่ให้ครั้งเดียว
   * ชื่อจะได้ไม่ว่าง · มีชื่อคุณอยู่แล้วไม่ทับ · ทำแล้วลบ wms:session ทิ้ง
   * ไม่งั้นคนที่ตั้งใจลบชื่อคุณจะได้ชื่อเก่ากลับมาทุกครั้งที่เปิดหน้า
   */
  (function carryOldSignInName() {
    try {
      var raw = localStorage.getItem('wms:session');
      if (raw == null) return;
      if (!read(KEYS.me)) {
        var s = null;
        try { s = JSON.parse(raw); } catch (e) { /* ค่าเสีย = ไม่มีชื่อให้ยก */ }
        var name = s && typeof s.name === 'string' ? s.name.trim().slice(0, 60) : '';
        if (name) write(KEYS.me, name);
      }
      localStorage.removeItem('wms:session');
    } catch (e) { /* เบราว์เซอร์ไม่ให้แตะที่เก็บ — หน้าตั้งค่าให้กรอกชื่อเอง */ }
  })();

  window.WmsSettings = {
    KEYS: KEYS,

    /** Apps Script URL ของออเดอร์ — ใช้ทั้งแท็บเทียบ Order และหน้าค้นหาออเดอร์ */
    orderUrl: function () { return read(KEYS.orderUrl); },
    setOrderUrl: function (v) { return write(KEYS.orderUrl, v); },

    /** Apps Script URL ของสต๊อก — คนละ deployment กับออเดอร์ได้ */
    stockUrl: function () { return read(KEYS.stockUrl); },
    setStockUrl: function (v) { return write(KEYS.stockUrl, v); },

    /** โลโก้บริษัทเป็น data URL — ใช้บนใบนำส่งสินค้า */
    logo: function () { return read(KEYS.logo); },
    setLogo: function (v) { return write(KEYS.logo, v); },

    /**
     * Apps Script URL ของไฟล์รถบริษัทส่วนกลาง
     *
     * เป็นคนละ deployment กับออเดอร์และสต๊อกเสมอ ไม่ใช่ URL เดียวกัน: ทั้งสองตัวนั้น
     * ผูกกับชีตของตัวเองและใช้ doGet ของตัวเองไปแล้ว ซึ่ง Apps Script มีได้
     * โปรเจกต์ละตัว — ตัวนี้จึงอยู่ในชีตแยกของมันเอง (ดู transport-api.gs)
     */
    transportUrl: function () { return read(KEYS.transportUrl); },
    setTransportUrl: function (v) { return write(KEYS.transportUrl, v); },

    /** รหัสสั้น ๆ ที่ต้องตรงกับ TRANSPORT_TOKEN ใน Apps Script — เว้นว่างได้ */
    transportToken: function () { return read(KEYS.transportToken); },
    setTransportToken: function (v) { return write(KEYS.transportToken, v); },

    /**
     * Apps Script URL ของตารางกะส่วนกลาง — ทุกเครื่องที่ใส่ URL กับรหัสเดียวกันเห็นตารางกะชุดเดียวกัน
     * อยู่ในชีตแยกของตัวเองเหมือนไฟล์รถบริษัท ด้วยเหตุผลเดียวกัน (ดู apps-script/roster-api.gs)
     */
    rosterUrl: function () { return read(KEYS.rosterUrl); },
    setRosterUrl: function (v) { return write(KEYS.rosterUrl, v); },

    /** ต้องตรงกับ ROSTER_TOKEN ใน Apps Script — สคริปต์ไม่รับคำขอที่ไม่มีรหัส เพราะในตารางกะมีชื่อพนักงาน */
    rosterToken: function () { return read(KEYS.rosterToken); },
    setRosterToken: function (v) { return write(KEYS.rosterToken, v); },

    /**
     * Apps Script URL ของชีต Transaction — ต้องเป็นสคริปต์ที่ผูกกับไฟล์ Transaction เอง
     * เพราะคิดยอดจากทุกแถวในไฟล์นั้น (ดู apps-script/tx-api.gs) ไม่ต้องมีรหัส สคริปต์อ่านอย่างเดียว
     */
    txUrl: function () { return read(KEYS.txUrl); },
    setTxUrl: function (v) { return write(KEYS.txUrl, v); },

    /**
     * Apps Script URL ของไฟล์เช็คตัดสต๊อก — ต้องผูกกับไฟล์ที่มีแท็บรายการตัดกับ Report ครบ 4 แท็บ
     * (ดู apps-script/cut-api.gs) ไม่ต้องมีรหัส สคริปต์อ่านอย่างเดียว
     */
    cutUrl: function () { return read(KEYS.cutUrl); },
    setCutUrl: function (v) { return write(KEYS.cutUrl, v); },

    /**
     * Apps Script URL กับรหัสหัวหน้าของนับสต๊อกใหญ่ (apps-script/stocktake-api.gs ผูกกับไฟล์ชีตใหม่ของมันเอง)
     * ใส่ในหน้านับสต๊อกใหญ่ เครื่องคนนับไม่ต้องใส่ เปิดจากลิงก์ที่หัวหน้าส่งให้
     */
    stUrl: function () { return read(KEYS.stUrl); },
    setStUrl: function (v) { return write(KEYS.stUrl, v); },
    stToken: function () { return read(KEYS.stToken); },
    setStToken: function (v) { return write(KEYS.stToken, v); },

    /**
     * Apps Script URL ของสมุดสต๊อก (apps-script/book-api.gs ผูกกับไฟล์ชีตใหม่ WMS สมุดสต๊อก ไม่ใช่ไฟล์ Transaction)
     * ใส่ในหน้าสมุดสต๊อก ทุกคนในทีม Inventory ใช้ URL เดียวกัน แต่ละคนเข้าด้วยชื่อกับรหัสของตัวเอง
     */
    bookUrl: function () { return read(KEYS.bookUrl); },
    setBookUrl: function (v) { return write(KEYS.bookUrl, v); },

    /**
     * URL เว็บแอปของ apps-script/fire-backup.gs (ระบบใหม่) ที่ลิงก์ Supply chain ใช้ อ่านได้แค่ชุดแชร์ของรายงาน FIFO
     * ตั้งที่ ⚙ ข้างปุ่ม 🔗 ลิงก์ Supply chain ในหน้า FIFO สต๊อก เฉพาะเครื่องคนที่ส่งลิงก์
     */
    shareUrl: function () { return read(KEYS.shareUrl); },
    setShareUrl: function (v) { return write(KEYS.shareUrl, v); },

    /**
     * ชื่อคนที่ใช้เครื่องนี้ — ติดไปกับไฟล์ที่บันทึกขึ้นส่วนกลาง
     *
     * ไม่ใช่การล็อกอินและไม่ได้กันอะไร แค่ให้เด็กคลังที่มาเลือกไฟล์รู้ว่าใครอัปมา
     * ไฟล์สองไฟล์ของวันเดียวกันจะได้ไม่ต้องเดาว่าอันไหนคือตัวจริง
     */
    me: function () { return read(KEYS.me); },
    setMe: function (v) { return write(KEYS.me, v); },

    // ══════════════════════════════════════════════════════════════════
    // สำรอง / กู้คืน
    //
    // ทุกอย่างที่ตั้งไว้อยู่ในเบราว์เซอร์เครื่องเดียว ไม่มีเซิร์ฟเวอร์เก็บให้
    // เปิดเครื่องใหม่ = ตั้งใหม่ทั้งหมดด้วยมือ ล้าง cache = หายเหมือนกัน
    // และที่หนักคือรายชื่อสินค้า 1,500 กว่ารายการ ซึ่งกู้เองไม่ได้
    // ══════════════════════════════════════════════════════════════════

    /**
     * คีย์ที่ห้ามใส่ในไฟล์สำรอง
     *
     * session / users เป็นของหน้าเข้าระบบเดิมที่เอาออกแล้ว (ดูข้างล่าง)
     * ส่วน orders/stock/transport:file เป็นข้อมูลของวัน กู้ข้ามวันมาแล้วอันตราย
     *
     * wms:me คือชื่อคนที่นั่งเครื่องนี้ ไม่ใช่การตั้งค่าของระบบ — เอาไฟล์ไปกู้อีกเครื่อง
     * แล้วไฟล์ที่อัปจากเครื่องนั้นจะขึ้นชื่อคนอื่น ซึ่งแย่กว่าไม่มีชื่อเลย เพราะเด็กคลัง
     * ที่มาเลือกไฟล์จะเชื่อชื่อที่เห็น
     *
     * wms:roster:sync คือเครื่องนี้ซิงก์ตารางกะกับชีตถึงฉบับไหน — กู้ไปอีกเครื่องแล้ว
     * เครื่องนั้นจะเข้าใจว่าตัวเองมีฉบับที่ตัวเองไม่เคยเห็น
     *
     * wms:tx:count:draft คือเลขที่คนบนเครื่องนี้นับค้างไว้ กู้ไปอีกเครื่องแล้วจะดูเหมือนนับแล้ว
     * ทั้งที่คนบนเครื่องนั้นยังไม่ได้เดินไปดูของ
     *
     * wms:cut:result กับ wms:cut:ledger คือผลตรวจรอบล่าสุด เป็นข้อมูลของเดือน กู้ไปอีกเครื่องแล้วจะดูเหมือนเพิ่งตรวจ
     * wms:lotpo:ledger ก็เป็นแถวขายที่ดึงไว้ของเดือนเหมือนกัน
     *
     * wms:st:out คือผลนับที่เครื่องนี้ยังส่งไม่ถึงชีต wms:st:dev คือรหัสเครื่อง wms:st:me คือทีม/ชื่อคนนับ
     * wms:st:cfg คือลิงก์นับที่เปิดในเครื่องนี้ wms:st:rd คือข้อมูลรอบที่โหลดไว้ใช้ตอนออฟไลน์
     * กู้ไปอีกเครื่องแล้วเครื่องนั้นจะส่งผลนับของคนอื่นซ้ำ หรือสองเครื่องใช้รหัสเดียวกันจนแยกไม่ออก
     *
     * wms:book:draft คือไฟล์ออเดอร์ที่วางค้างในหน้าตัดขายกับชุดที่ส่งค้าง กู้ไปอีกเครื่องแล้วอาจส่งชุดเดิมซ้ำจากสองเครื่อง
     *
     * wms:team: ทั้งหมดเป็นของแอปทีม (team/) ซึ่งเป็นแอปแยก ข้อมูลจริงอยู่บน Supabase ของทีม
     * ในนั้นมีบัญชีที่จำไว้ (wms:team:me) กับฉบับที่ซิงก์ถึง (wms:team:sync) กู้ไปอีกเครื่องแล้ว
     * เครื่องนั้นจะเปิดออฟไลน์ด้วยสิทธิ์ของคนอื่น หรือเข้าใจว่ามีฉบับที่ไม่เคยเห็น
     */
    SKIP: ['wms:session', 'wms:users' /* สองตัวนี้ของหน้าเข้าระบบเดิม (เอาออกแล้ว): ชื่อที่เข้าอยู่ กับรายชื่อผู้ใช้พร้อมรหัส hash
                                         เครื่องเก่ายังมีค้าง ไม่สำรองและไม่กู้จากไฟล์เก่า */, 'wms:orders', 'wms:stock', 'wms:transport:file', 'wms:me', 'wms:roster:sync', 'wms:tx:count:draft', 'wms:cut:result', 'wms:cut:ledger', 'wms:lotpo:ledger',
      'wms:st:out', 'wms:st:dev', 'wms:st:me', 'wms:st:mine', 'wms:st:cfg', 'wms:st:rd', 'wms:book:draft', 'wms:team:'],

    /**
     * ไฟล์สำรองแยกเป็นสองชนิด ตามสิ่งที่ "หลุดแล้วเสียหายต่างกัน"
     *
     * KEY  — กุญแจ: Apps Script URL ทุกตัว, รหัสเขียนไฟล์รถ, รหัสตารางกะ
     *   ใครได้ไฟล์นี้ไปอ่านออเดอร์ได้ทั้งหมด รวมชื่อ ที่อยู่
     *   เบอร์โทรลูกค้าทุกคน และเขียนทับรายการจัดส่งที่เด็กคลังจะทำตามได้ด้วย
     *   ไฟล์นี้เท่ากับสิทธิ์เข้าถึงระบบ ไม่ใช่แค่การตั้งค่า
     *
     * DATA — ข้อมูลอ้างอิง: รายชื่อสินค้า คู่รหัสขาย↔แถม โลโก้ เป็นของภายในบริษัท
     *   แต่ไม่ได้เปิดประตูอะไรให้ใคร ส่งให้เพื่อนร่วมทีมตั้งเครื่องใหม่ได้โดยไม่ต้อง
     *   ยื่นกุญแจไปด้วย ซึ่งเป็นเหตุผลทั้งหมดที่แยกสองไฟล์
     *
     * แยกด้วยรายการที่เขียนไว้ตรง ๆ ไม่ใช่กฎอัตโนมัติ เพราะการเดาผิดข้างเดียว
     * แปลว่ากุญแจหลุดไปอยู่ในไฟล์ที่คนตั้งใจส่งต่อ — คีย์ใหม่ที่ไม่ได้อยู่ในรายการ
     * จะถูกนับเป็น KEY ไว้ก่อนเสมอ
     */
    DATA_KEYS: ['wms:wh:sku', 'wms:sku:names', 'wms:transport:logo'],

    /** @returns {'key'|'data'} คีย์นี้อยู่ไฟล์ไหน */
    kindOf: function (k) {
      return window.WmsSettings.DATA_KEYS.indexOf(k) === -1 ? 'key' : 'data';
    },

    /**
     * เก็บทุกคีย์ที่เป็นการตั้งค่า ไม่ใช่รายการที่เขียนไว้ตายตัว
     * — ถ้าเขียนรายชื่อไว้ พอมีการตั้งค่าใหม่เพิ่มทีหลังมันจะไม่ถูกสำรองโดยไม่มีใครรู้
     *   จนถึงวันที่ต้องกู้จริง
     */
    exportAll: function (kind) {
      var self = window.WmsSettings, data = {};
      try {
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (!/^(wms:|orderapp_)/.test(k)) continue;
          if (self.SKIP.some(function (p) { return k === p || k.indexOf(p) === 0; })) continue;
          if (kind && self.kindOf(k) !== kind) continue;
          data[k] = localStorage.getItem(k);
        }
      } catch (e) {}
      return {
        app: 'WMS Management by gun',
        kind: 'settings-backup',
        /* part บอกว่าไฟล์นี้เป็นชนิดไหน ไฟล์เก่าที่ไม่มีช่องนี้ = ไฟล์รวมแบบเดิม
           ยังกู้คืนได้ตามปกติ ไม่งั้นไฟล์ที่ทุกคนเก็บไว้จะใช้ไม่ได้ทันทีที่อัปเดต */
        part: kind || 'all',
        at: Date.now(), data: data,
      };
    },

    /** สรุปว่าในไฟล์/ในเครื่องมีอะไรบ้าง ใช้ให้คนดูก่อนกดทับ */
    describe: function (data) {
      var d = data || {};
      var skus = 0;
      try { skus = ((JSON.parse(d['wms:wh:sku'] || 'null') || {}).items || []).length; } catch (e) {}
      var names = 0;
      try { names = Object.keys((JSON.parse(d['wms:sku:names'] || 'null') || {}).names || {}).length; } catch (e) {}
      return {
        orderUrl: !!d[KEYS.orderUrl], stockUrl: !!d[KEYS.stockUrl],
        transportUrl: !!d[KEYS.transportUrl], rosterUrl: !!d[KEYS.rosterUrl], txUrl: !!d[KEYS.txUrl], cutUrl: !!d[KEYS.cutUrl], logo: !!d[KEYS.logo],
        token: !!d[KEYS.transportToken],
        skus: skus, names: names,
        /* มีกุญแจอยู่ในไฟล์ไหม — ใช้เตือนตอนคนกำลังจะส่งไฟล์ต่อ */
        hasKeys: Object.keys(d).some(function (k) { return window.WmsSettings.kindOf(k) === 'key'; }),
        others: Object.keys(d).filter(function (k) {
          return [KEYS.orderUrl, KEYS.stockUrl, KEYS.transportUrl, KEYS.rosterUrl, KEYS.txUrl, KEYS.cutUrl, KEYS.logo,
                  'wms:users', 'wms:wh:sku'].indexOf(k) === -1;
        }).length,
        keys: Object.keys(d).length,
      };
    },

    /**
     * เขียนทับของเดิมทั้งชุด — ผู้เรียกต้องให้คนยืนยันก่อน โดยเทียบกับ describe()
     * ของเครื่องปัจจุบันให้เห็นว่ากำลังทับอะไรอยู่
     * @returns {{ok:boolean, written?:number, error?:string}}
     */
    /**
     * เขียนทับเฉพาะคีย์ที่มีอยู่ในไฟล์ คีย์อื่นในเครื่องไม่ถูกแตะ
     *
     * สำคัญตอนแยกสองไฟล์: กู้ไฟล์ข้อมูลสินค้าแล้ว URL กับรหัสในเครื่อง
     * ต้องอยู่ครบเหมือนเดิม ไม่ใช่หายไปเพราะไฟล์นั้นไม่มีมันอยู่
     */
    importAll: function (file) {
      if (!file || file.kind !== 'settings-backup' || !file.data || typeof file.data !== 'object') {
        return { ok: false, error: 'ไฟล์นี้ไม่ใช่ไฟล์สำรองของระบบ' };
      }
      var self = window.WmsSettings, n = 0;
      try {
        for (var k in file.data) {
          if (!/^(wms:|orderapp_)/.test(k)) continue;
          if (self.SKIP.some(function (p) { return k === p || k.indexOf(p) === 0; })) continue;
          localStorage.setItem(k, String(file.data[k]));
          n++;
        }
      } catch (e) {
        return { ok: false, error: 'เขียนไม่ได้ — พื้นที่เต็มหรือโหมดส่วนตัว (กู้ไปแล้ว ' + n + ' รายการ)' };
      }
      return { ok: true, written: n };
    },
  };
})();
