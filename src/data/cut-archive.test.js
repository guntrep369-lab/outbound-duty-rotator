/**
 * ย้ายเดือนเก่าออกไปไฟล์เก็บ: apps-script/cut-api.gs ส่วน "ไฟล์เก็บ" กับ "ย้ายเดือนเก่าออก"
 *
 * ส่วนนี้ลบแถวในไฟล์จริงของผู้ใช้ เทสต์จึงรันสคริปต์จริงกับไฟล์ชีตปลอมที่ลบแถว ทำสำเนา และเปิดไฟล์อื่นได้
 * เช็คว่าแถวเดือนเก่าทุกแถวไปอยู่ในไฟล์เก็บก่อนถูกลบ และหน้าเว็บยังอ่านเดือนเก่าได้
 * ข้อมูลในเทสต์สมมติขึ้นทั้งหมด repo นี้เป็นสาธารณะ
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { sharedMocks } from './gas-shared-mock.js';

const SRC = fs.readFileSync(path.resolve(__dirname, '../../apps-script/cut-api.gs'), 'utf8');

const NAMES = { tx: 'ตัดสต๊อกระบบ Transaction', tr: 'ตัดสต๊อกระบบ TRcloud', jst: 'Report order ระบบJST', crm: 'Report order ระบบ CRM', tf: 'Report order ระบบโอนย้าย' };
const HEADS = {
  tx: ['Date', 'Sup', 'เลขออเดอร์ก่อนที่จะแยกบิล', 'เลขภายใน', 'เลขคำสั่งซื้อออนไลน์', 'SKU', 'แบรนด์', 'ขนาด', 'SUM of', ''],
  tr: ['วันที่', 'SYS ID', 'DT', 'รหัสสินค้า', 'อธิบายรายการ', 'หน่วย', 'Serial / Lot', 'กลุ่มสินค้า', 'หมวดสินค้า', 'Location', 'พนักงาน', 'แผนก', 'โครงการ', 'คลังสินค้า', 'Engine', 'รับเข้า (ปริมาณ)', 'เบิกออก (ปริมาณ)'],
  jst: ['หมายเลขคำสั่งซื้อออนไลน์', 'หมายเลขออเดอร์ภายใน', 'สถานะ', 'บริษัทขนส่ง', 'หมายเลขพัสดุ', 'สถานะขนส่ง', 'คลัง', 'วันที่ออกจากคลังสินค้า', 'รหัสสินค้า', 'ชื่อสินค้า', 'จำนวนสินค้า', 'รหัสแบบสินค้า', 'รูปแบบสินค้า'],
  crm: ['วันที่', 'ขนส่ง', 'Order ID', 'SKU', 'แบรนด์', 'ขนาด', 'จำนวน'],
  tf: ['หมายเลขใบโอนย้ายสินค้า', 'เลขใบส่งออก', 'สถานะออกจากคลัง', 'โอนเข้าคลัง', 'จำนวนโอนย้ายทั้งหมด', 'จำนวนออกคลัง', 'วันที่จัดส่ง', 'รหัสสินค้า', 'ชื่อสินค้า', 'จำนวนการโอนย้ายสินค้า'],
};
const A = 'AAA0000000001';
const when = (s) => new Date(`${s}T12:00:00Z`);
const jst = (ref, d, qty = 1) => [`ON${ref}`, ref, 'จัดส่งแล้ว', 'ขนส่งเอ', `TRK${ref}`, 'จัดส่งแล้ว', 'คลังเอ', when(d), A, 'สินค้าสมมติ', qty, A, ''];
const crm = (ref, d, qty = 1) => [when(d), 'ขนส่งบี', ref, A, 'แบรนด์', '', qty];
const tf = (slip, d, qty = 1) => [slip, `EX${slip}`, 'จัดส่งแล้ว', 'Store_สมมติ', 99, qty, when(d), A, 'สินค้าสมมติ', qty];
const tx = (ref, d, qty = 1, src = 'JST') => [d, 'ขนส่งเอ', '', ref, '', A, 'แบรนด์', '', qty, src];
const tr = (ref, d, qty = 1) => [when(d), 1, when(d), A, ref, 'Unit', 'ขนส่งเอ', '', '', '', '', 'OB', '', 'WH', 'import', 0, qty];

const KEEP = '2026-05-01';
const MAIN_ID = 'MAINFILE00000000000000001';

/* ── ชีตปลอมที่เขียนได้ ─────────────────────────────────────────────────── */

const empty = (v) => v === '' || v === null || v === undefined;

function makeSheet(name, rows, o = {}) {
  const sh = {
    name,
    rows: rows.map((r) => r.slice()),
    formulas: o.formula ? { '1,1': o.formula } : {},
    maxRows: rows.length + (o.extra ?? 3),
    maxCols: o.cols ?? 26,
    frozen: o.frozen ?? 1,
    getName: () => sh.name,
    getSheetId: () => 7,
    getLastRow: () => {
      let n = sh.rows.length;
      while (n > 0 && (sh.rows[n - 1] || []).every(empty)) n--;
      return n;
    },
    getLastColumn: () => sh.rows.reduce((m, r) => {
      let n = (r || []).length;
      while (n > 0 && empty(r[n - 1])) n--;
      return Math.max(m, n);
    }, 0),
    getMaxRows: () => sh.maxRows,
    getMaxColumns: () => sh.maxCols,
    getRange: (r, c, nr = 1, nc = 1) => rangeOf(sh, r, c, nr, nc),
    deleteRows: (start, n) => {
      if (start < 1 || n < 1 || start + n - 1 > sh.maxRows) throw new Error(`ลบแถวเกินขอบ ${start},${n}`);
      if (sh.maxRows - n <= sh.frozen) throw new Error('ลบแถวที่ไม่ได้ตรึงจนหมดไม่ได้');
      sh.rows.splice(start - 1, n);
      sh.maxRows -= n;
    },
    insertRowsAfter: (after, n) => { sh.maxRows += n; },
    deleteColumns: (c, n) => {
      if (c < 1 || c + n - 1 > sh.maxCols) throw new Error(`ลบคอลัมน์เกินขอบ ${c},${n}`);
      if (sh.rows.some((r) => r.slice(c - 1).some((v) => !empty(v)))) throw new Error('ลบคอลัมน์ที่มีข้อมูล');
      sh.maxCols -= n;
    },
    clearContents: () => { sh.rows = []; sh.formulas = {}; },
    setFrozenRows: (n) => { sh.frozen = n; },
    getFrozenRows: () => sh.frozen,
    getFrozenColumns: () => 0,
  };
  return sh;
}

function rangeOf(sh, r, c, nr, nc) {
  if (r < 1 || c < 1 || r + nr - 1 > sh.maxRows) throw new Error(`ช่วงเกินขอบชีต ${sh.name} ${r},${c},${nr},${nc}`);
  const cells = (fn) => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (__, j) => fn(r + i, c + j)));
  const range = {
    getValues: () => cells((y, x) => { const v = (sh.rows[y - 1] || [])[x - 1]; return empty(v) ? '' : v; }),
    getFormulas: () => cells((y, x) => sh.formulas[`${y},${x}`] || ''),
    getFormula: () => sh.formulas[`${r},${c}`] || '',
    setValues: (vals) => {
      if (vals.length !== nr || vals.some((v) => v.length !== nc)) throw new Error('ขนาดข้อมูลไม่ตรงกับช่วง');
      vals.forEach((v, i) => {
        while (sh.rows.length < r + i) sh.rows.push([]);
        const row = sh.rows[r + i - 1];
        v.forEach((x, j) => { row[c + j - 1] = x; });
      });
      return range;
    },
    clearContent: () => { cells((y, x) => { if (sh.rows[y - 1]) sh.rows[y - 1][x - 1] = ''; }); return range; },
    setNumberFormat: () => range,
  };
  return range;
}

function makeBook(id, name, sheets) {
  const ss = {
    id,
    name,
    sheets,
    getId: () => id,
    getName: () => ss.name,
    getUrl: () => `https://docs.google.com/spreadsheets/d/${id}/edit`,
    getSpreadsheetTimeZone: () => 'Asia/Bangkok',
    getSheetByName: (n) => ss.sheets.find((s) => s.name === n) || null,
    getSheets: () => ss.sheets.slice(),
    insertSheet: (n, at) => { const sh = makeSheet(n, [], { extra: 1000 }); ss.sheets.splice(at, 0, sh); return sh; },
    deleteSheet: (sh) => { ss.sheets.splice(ss.sheets.indexOf(sh), 1); },
  };
  return ss;
}

/** สำเนาแบบ Drive: แท็บที่ดึงด้วยสูตรในสำเนายังไม่ได้รับอนุญาตให้ดึงข้อมูล ขึ้น #REF! ทั้งแท็บ */
function cloneBook(src, id, name) {
  return makeBook(id, name, src.sheets.map((s) => {
    const c = makeSheet(s.name, s.rows, { extra: s.maxRows - s.rows.length, cols: s.maxCols, frozen: s.frozen });
    c.formulas = { ...s.formulas };
    if (Object.keys(s.formulas).length) c.rows = [['#REF!']];
    return c;
  }));
}

/** ไฟล์หลักแบบที่เจอจริง: Report สองเดือนกว่า แท็บ Transaction ดึงด้วยสูตร แท็บโอนย้ายมีแต่เดือนเก่า */
function mainBook(o = {}) {
  const sheets = [
    makeSheet(NAMES.jst, [HEADS.jst,
      jst('J1', '2026-03-10'), jst('J2', '2026-04-15'), jst('J3', '2026-04-30', 2), jst('J4', '2026-05-02'), jst('J5', '2026-05-20')]),
    makeSheet(NAMES.crm, [HEADS.crm, crm('C1', '2026-04-20'), crm('C2', '2026-05-03')]),
    makeSheet(NAMES.tf, [HEADS.tf, tf('TF-1', '2026-04-28', 3)], { extra: 0 }),
    makeSheet(NAMES.tx, [HEADS.tx,
      tx('J1', '2026-03-10'), tx('J2', '2026-04-15'), tx('C1', '2026-04-20'), tx('X9', '2026-04-27', 4), tx('TF-1', '2026-04-28', 3, 'โอนย้าย'),
      tx('J3', '2026-04-30', 2), tx('J4', '2026-05-02'), tx('C2', '2026-05-03'), tx('J5', '2026-05-20'),
      ['', 'ขนส่งเอ', '', 'NODATE', '', A, 'แบรนด์', '', 1, 'JST']], o.txPlain ? {} : { formula: '=IMPORTRANGE("สมมติ","Upload!A1:J20000")' }),
    makeSheet(NAMES.tr, [HEADS.tr,
      tr('J1', '2026-03-10'), tr('J2', '2026-04-15'), tr('C1', '2026-04-20'), tr('X9', '2026-04-26', 4), tr('TF-1', '2026-04-28', 3),
      tr('J3', '2026-04-30', 2), tr('J4', '2026-05-02'), tr('C2', '2026-05-05'), tr('J5', '2026-05-20')]),
    makeSheet('บันทึกการแก้', [['เวลา', 'คนกด']]),
  ];
  return makeBook(MAIN_ID, 'ตัดสต๊อกรายวัน สมมติ', sheets);
}

/** รันสคริปต์จริงกับไฟล์ปลอม change แก้ค่าคงที่ในสคริปต์ได้ เช่นเวลาต่อรอบ */
function harness(o = {}) {
  let src = SRC;
  Object.entries(o.change || {}).forEach(([a, b]) => {
    if (!src.includes(a)) throw new Error(`ไม่พบ ${a} ในสคริปต์`);
    src = src.replace(a, b);
  });
  const main = o.main || mainBook(o);
  const books = { [MAIN_ID]: main };
  const opened = [];
  const copies = [];
  const sm = sharedMocks();
  let next = 1;
  const driveFile = sm.env.DriveApp.getFileById;
  const env = {
    ...sm.env,
    SpreadsheetApp: {
      getActiveSpreadsheet: () => main,
      openById: (id) => {
        opened.push(id);
        if (!books[id]) throw new Error('ไม่พบไฟล์');
        return books[id];
      },
    },
    DriveApp: {
      ...sm.env.DriveApp,
      getFileById: (id) => {
        const ss = books[id];
        if (!ss) return driveFile(id);
        return {
          getName: () => ss.name,
          getParents: () => {
            let used = false;
            return { hasNext: () => !used, next: () => { used = true; return { name: 'โฟลเดอร์สมมติ' }; } };
          },
          makeCopy: (name, folder) => {
            if (o.copyFails) throw new Error(o.copyFails);
            const id2 = `COPYFILE0000000000000000${next++}`;
            books[id2] = cloneBook(ss, id2, name);
            copies.push({ id: id2, folder: folder && folder.name });
            return { getId: () => id2 };
          },
        };
      },
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: { formatDate: (d) => d.toISOString().slice(0, 10) },
    ContentService: { createTextOutput: (s) => ({ text: s, setMimeType() { return this; } }), MimeType: { JSON: 'json' } },
    ...(o.env || {}),
  };
  const gs = new Function(...Object.keys(env), `${src}\nreturn { doGet: doGet, doPost: doPost, allowArchive: allowArchive };`)(...Object.values(env));
  const get = (p) => JSON.parse(gs.doGet({ parameter: p }).text);
  const post = (body) => JSON.parse(gs.doPost({ postData: { contents: JSON.stringify(body) } }).text);
  const arc = (step, keep = KEEP) => post({ op: 'archive', step, keep, by: 'สมมติ' });
  /** กดทำต่อจนจบขั้น เหมือนหน้าเว็บ */
  const until = (step, keep = KEEP) => {
    for (let i = 0; i < 200; i++) {
      const r = arc(step, keep);
      if (r.error || r.done || !r.more) return r;
    }
    throw new Error('ไม่จบสักที');
  };
  return { main, books, opened, copies, sm, gs, get, post, arc, until };
}

const datesIn = (sh, col) => sh.rows.slice(1).filter((r) => r.some((v) => !empty(v))).map((r) => {
  const v = r[col];
  return v instanceof Date ? v.toISOString().slice(0, 10) : String(v);
});

/* ── เทสต์ ──────────────────────────────────────────────────────────────── */

describe('cut-api.gs — ย้ายเดือนเก่าออก: นับก่อน', () => {
  it('นับแถวที่จะย้ายของแต่ละแท็บ แท็บตัดสต๊อกเก็บช่วงทับ 7 วัน แท็บที่ดึงด้วยสูตรไม่ลบ', () => {
    const h = harness();
    const p = h.arc('plan');
    expect(p.error).toBeUndefined();
    expect(p.ok).toBe(true);
    expect(p.from).toBe('2026-03-10');
    expect(p.to).toBe('2026-04-30');
    const by = Object.fromEntries(p.tabs.map((t) => [t.key, t]));
    expect([by.jst.rows, by.jst.move, by.jst.cut]).toEqual([5, 3, KEEP]);
    expect([by.crm.move, by.tf.move]).toEqual([1, 1]);
    expect(by.tr.cut).toBe('2026-04-24');
    expect(by.tr.move).toBe(3);   // 10/3, 15/4, 20/4 ส่วน 26/4 เป็นต้นไปอยู่ในช่วงทับ
    expect(by.tx.formula).toBe(true);
    expect([by.tx.move, by.tx.old, by.tx.blank]).toEqual([0, 3, 1]);
    /* นับอย่างเดียว ไม่แตะไฟล์ ไม่ทำสำเนา */
    expect(h.copies).toEqual([]);
    expect(h.main.getSheetByName(NAMES.jst).rows.length).toBe(6);
    expect(h.sm.store['arc-run']).toBeUndefined();
  });

  it('เลือกได้เฉพาะวันที่ 1 ของเดือนที่จบแล้ว และต้องมีของให้ย้าย', () => {
    const h = harness();
    expect(h.arc('plan', '2026-05-15').error).toContain('เดือน');
    expect(h.arc('plan', '2999-01-01').error).toContain('เดือนที่จบแล้ว');
    const none = h.arc('plan', '2026-03-01');
    expect(none.ok).toBe(false);
    expect(none.msg).toContain('ไม่มีอะไรให้ย้าย');
  });

  it('แท็บที่วันที่สลับไปมาจนต้องลบหลายช่วง ให้เรียงก่อน ยังไม่เริ่ม', () => {
    const h = harness({ change: { 'var ARC_RUNS_MAX = 300;': 'var ARC_RUNS_MAX = 1;' } });
    const jstTab = h.main.getSheetByName(NAMES.jst);
    jstTab.rows.push(jst('J6', '2026-04-01'));   // เดือนเก่าต่อท้ายเดือนใหม่ แถวที่ต้องลบแยกเป็นสองช่วง
    jstTab.maxRows++;
    const p = h.arc('plan');
    expect(p.ok).toBe(false);
    expect(p.msg).toContain('JST');
    expect(h.arc('copy').error).toContain('เรียง');
    expect(h.copies).toEqual([]);
  });
});

describe('cut-api.gs — ย้ายเดือนเก่าออก: ทำสำเนาแล้วลบ', () => {
  it('ครบทุกขั้น: สำเนามีเดือนเก่าครบ ไฟล์หลักเหลือเดือนใหม่ จดในแท็บไฟล์เก็บ', () => {
    const h = harness();
    const c = h.until('copy');
    expect(c.error).toBeUndefined();
    expect(c.run.stage).toBe('ready');
    expect(c.run.check.every((x) => x.ok)).toBe(true);
    expect(h.copies).toHaveLength(1);
    expect(h.copies[0].folder).toBe('โฟลเดอร์สมมติ');
    const copy = h.books[h.copies[0].id];
    expect(copy.name).toBe('ตัดสต๊อกรายวัน สมมติ · เก็บ 2026-03-10 ถึง 2026-04-30');

    /* ก่อนกดลบ ไฟล์หลักยังครบ */
    expect(datesIn(h.main.getSheetByName(NAMES.jst), 7)).toHaveLength(5);

    /* สำเนา: Report เดือนเก่าเท่านั้น แท็บตัดเก็บถึงก่อน 8/5 แท็บที่ดึงด้วยสูตรเป็นค่าคงที่ */
    expect(datesIn(copy.getSheetByName(NAMES.jst), 7)).toEqual(['2026-03-10', '2026-04-15', '2026-04-30']);
    expect(datesIn(copy.getSheetByName(NAMES.crm), 0)).toEqual(['2026-04-20']);
    expect(datesIn(copy.getSheetByName(NAMES.tf), 6)).toEqual(['2026-04-28']);
    expect(datesIn(copy.getSheetByName(NAMES.tr), 0)).toEqual(['2026-03-10', '2026-04-15', '2026-04-20', '2026-04-26', '2026-04-28', '2026-04-30', '2026-05-02', '2026-05-05']);
    const ctx = copy.getSheetByName(NAMES.tx);
    expect(ctx.formulas).toEqual({});
    expect(ctx.rows[0]).toEqual(HEADS.tx);
    expect(datesIn(ctx, 0)).toEqual(['2026-03-10', '2026-04-15', '2026-04-20', '2026-04-27', '2026-04-28', '2026-04-30', '2026-05-02', '2026-05-03', '']);
    expect(copy.getSheetByName('ไฟล์เก็บ')).toBeNull();

    const t = h.until('trim');
    expect(t.error).toBeUndefined();
    expect(t.done).toBe(true);
    expect(t.cut.map((x) => `${x.key}:${x.rows}`)).toEqual(['jst:3', 'crm:1', 'tf:1', 'tr:3']);
    expect(t.frozen).toEqual(['tx']);
    expect(t.book.id).toBe(h.copies[0].id);

    /* ไฟล์หลัก: Report เหลือเดือนใหม่ TRcloud เหลือตั้งแต่ 24/4 Transaction ไม่แตะ */
    expect(datesIn(h.main.getSheetByName(NAMES.jst), 7)).toEqual(['2026-05-02', '2026-05-20']);
    expect(datesIn(h.main.getSheetByName(NAMES.crm), 0)).toEqual(['2026-05-03']);
    expect(datesIn(h.main.getSheetByName(NAMES.tr), 0)).toEqual(['2026-04-26', '2026-04-28', '2026-04-30', '2026-05-02', '2026-05-05', '2026-05-20']);
    const mtf = h.main.getSheetByName(NAMES.tf);
    expect(mtf.rows[0]).toEqual(HEADS.tf);
    expect(mtf.getLastRow()).toBe(1);   // ลบหมดทุกแถวข้อมูล เหลือหัวตารางกับแถวว่าง
    expect(h.main.getSheetByName(NAMES.tx).rows).toHaveLength(11);

    /* ทุกแถวเดือนเก่าที่หายจากไฟล์หลักอยู่ในสำเนา */
    const reg = h.main.getSheetByName('ไฟล์เก็บ');
    expect(reg.rows[1].slice(0, 4)).toEqual(['2026-03-10', '2026-04-30', copy.name, copy.getUrl()]);
    expect(reg.rows[1][6]).toBe('ย้ายแล้ว');
    expect(reg.rows[1][7]).toBe('JST 3 · CRM 1 · โอนย้าย 1 · TRcloud 3 · Transaction ดึงด้วยสูตร ไม่ได้ลบ');
    expect(h.sm.store['arc-run']).toBeUndefined();

    const books = h.get({ api: 'cut-books' });
    expect(books.books.map((b) => [b.id, b.from, b.to])).toEqual([[copy.id, '2026-03-10', '2026-04-30']]);
    expect(books.main.from).toBe(KEEP);
    expect(books.run).toBeNull();
  });

  it('แท็บ Transaction ที่วางเป็นค่า (ไม่ใช่สูตร) ลบในไฟล์หลักเหมือนแท็บตัดอื่น', () => {
    const h = harness({ txPlain: true });
    expect(h.until('copy').run.stage).toBe('ready');
    const t = h.until('trim');
    expect(t.cut.map((x) => x.key)).toEqual(['jst', 'crm', 'tf', 'tx', 'tr']);
    /* แถวที่ไม่มีวันที่ไม่ลบ */
    expect(datesIn(h.main.getSheetByName(NAMES.tx), 0)).toEqual(['2026-04-27', '2026-04-28', '2026-04-30', '2026-05-02', '2026-05-03', '2026-05-20', '']);
  });

  it('ไฟล์ใหญ่ทำไม่จบในรอบเดียว กดต่อแล้วได้ผลเหมือนทำรวดเดียว', () => {
    const slow = harness({ change: { 'var ARC_BUDGET_MS = 240000;': 'var ARC_BUDGET_MS = -1;', 'var READ_ROWS = 20000;': 'var READ_ROWS = 2;' } });
    const fast = harness();
    let rounds = 0;
    for (;;) {
      const r = slow.arc('copy');
      rounds++;
      expect(r.error).toBeUndefined();
      if (!r.more) break;
    }
    expect(rounds).toBeGreaterThan(5);
    fast.until('copy');
    let r;
    do { r = slow.arc('trim'); } while (!r.done && !r.error);
    fast.until('trim');
    const dump = (h) => Object.values(NAMES).map((n) => [h.main.getSheetByName(n).rows, h.books[h.copies[0].id].getSheetByName(n).rows]);
    expect(dump(slow)).toEqual(dump(fast));
  });

  it('สำเนาไม่ครบ (มีแถวหายระหว่างทำ) ไม่ลบอะไรในไฟล์หลัก และยกเลิกได้', () => {
    const h = harness({ change: { 'var ARC_BUDGET_MS = 240000;': 'var ARC_BUDGET_MS = -1;' } });
    let r = h.arc('copy');
    while (r.run.stage === 'cut') r = h.arc('copy');
    h.books[h.copies[0].id].getSheetByName(NAMES.crm).rows.pop();   // แถวของ 20/4 หายจากสำเนา
    r = h.until('copy');
    expect(r.run.stage).toBe('failed');
    expect(r.run.msg).toContain('CRM');
    expect(r.run.msg).toContain('2026-04-20');
    expect(h.arc('trim').error).toBeTruthy();
    expect(h.main.getSheetByName(NAMES.jst).rows).toHaveLength(6);
    expect(h.main.getSheetByName(NAMES.crm).rows).toHaveLength(3);
    const c = h.arc('cancel');
    expect(c.left.url).toContain(h.copies[0].id);
    expect(h.sm.store['arc-run']).toBeUndefined();
    expect(h.get({ api: 'cut-books' }).books).toEqual([]);
  });

  it('มีคนวางแถวเดือนเก่าเพิ่มในไฟล์หลักหลังทำสำเนา ขั้นลบเช็คเจอ ไม่ลบแท็บนั้น', () => {
    const h = harness();
    h.until('copy');
    const jstTab = h.main.getSheetByName(NAMES.jst);
    jstTab.rows.splice(2, 0, jst('LATE', '2026-04-16'));
    jstTab.maxRows++;
    const r = h.arc('trim');
    expect(r.error).toContain('JST');
    expect(jstTab.rows).toHaveLength(7);
    /* ยังไม่ได้ลบอะไร ยกเลิกได้ */
    expect(h.arc('cancel').error).toBeUndefined();
  });

  it('ลบไปแล้วบางแท็บ ยกเลิกไม่ได้ ต้องกดลบต่อให้จบ', () => {
    const h = harness();
    h.until('copy');
    const tr0 = h.main.getSheetByName(NAMES.tr);
    tr0.rows.splice(1, 0, tr('LATE', '2026-03-11'));   // TRcloud เป็นแท็บท้าย Report ลบไปก่อนแล้ว
    tr0.maxRows++;
    expect(h.arc('trim').error).toContain('TRcloud');
    expect(h.arc('cancel').error).toContain('ยกเลิกไม่ได้');
    tr0.rows.splice(1, 1);
    tr0.maxRows--;
    expect(h.arc('trim').done).toBe(true);
  });

  it('สคริปต์ถูกตัดจบกลางการลบ (ไฟล์หลักเหลือน้อยกว่าสำเนา) กดลบต่อได้ แต่ยกเลิกไม่ได้', () => {
    const h = harness();
    h.until('copy');
    /* รอบที่ตายไปลบ JST ไปแล้วสองแถว ยังไม่ทันจด */
    h.sm.store['arc-run'] = JSON.stringify({ ...JSON.parse(h.sm.store['arc-run']), stage: 'trim', i: 0, cut: [], dropping: 'jst' });
    const jstTab = h.main.getSheetByName(NAMES.jst);
    jstTab.rows.splice(1, 2);
    jstTab.maxRows -= 2;
    expect(h.arc('cancel').error).toContain('ยกเลิกไม่ได้');
    const t = h.until('trim');
    expect(t.done).toBe(true);
    expect(datesIn(jstTab, 7)).toEqual(['2026-05-02', '2026-05-20']);
    expect(datesIn(h.books[h.copies[0].id].getSheetByName(NAMES.jst), 7)).toEqual(['2026-03-10', '2026-04-15', '2026-04-30']);
  });

  it('มีงานย้ายช่วงอื่นค้างอยู่ หรืออีกเครื่องกำลังทำอยู่ ไม่เริ่มซ้อน', () => {
    const h = harness({ change: { 'var ARC_BUDGET_MS = 240000;': 'var ARC_BUDGET_MS = -1;' } });
    h.arc('copy');
    expect(h.arc('copy', '2026-04-01').error).toContain('ค้างอยู่');
    h.sm.store['arc-busy'] = String(Date.now());
    const busy = h.arc('copy');
    expect(busy.busy).toBe(true);
    expect(h.copies).toHaveLength(1);
  });

  it('ย้ายแล้ว ย้ายเดือนเดิมซ้ำไม่ได้', () => {
    const h = harness();
    h.until('copy');
    h.until('trim');
    expect(h.arc('plan').error).toContain('ย้ายไปไฟล์เก็บแล้ว');
  });
});

describe('cut-api.gs — อ่านไฟล์เก็บ', () => {
  function moved() {
    const h = harness();
    h.until('copy');
    h.until('trim');
    return { ...h, copyId: h.copies[0].id };
  }

  it('ตรวจไฟล์เก็บได้ เห็นเดือนเก่าตามเดิม ส่วนไฟล์หลักเหลือเดือนใหม่', () => {
    const h = moved();
    const old = h.get({ api: 'cut-check', book: h.copyId });
    expect(old.error).toBeUndefined();
    expect(old.period).toEqual({ from: '2026-03-10', to: '2026-04-30' });
    expect(old.book.id).toBe(h.copyId);
    expect(old.recon.okTx).toBe(true);
    expect(old.recon.okTr).toBe(true);
    const now = h.get({ api: 'cut-check' });
    expect(now.period).toEqual({ from: '2026-05-02', to: '2026-05-20' });
    expect(now.book).toBeUndefined();
    /* ออเดอร์คาบเดือน (J3 ส่ง 30/4) ยังจับคู่ครบในไฟล์เก็บ ไม่ขึ้นเป็นยังไม่ตัด */
    expect(old.rows.filter((r) => r.ref === 'J3')).toEqual([]);
    expect(old.kinds.under.total).toBe(0);
    expect(now.kinds.under.total).toBe(0);
  });

  it('ผลตรวจไฟล์เก็บเก็บเป็นชุดกลางแยกจากไฟล์หลัก', () => {
    const h = moved();
    const a = h.get({ api: 'cut-check', book: h.copyId, shared: '1' });
    expect(h.sm.info(`cut-check:${h.copyId}`)).toBeTruthy();
    expect(h.sm.info('cut-check')).toBeNull();
    const b = h.get({ api: 'cut-check', book: h.copyId, shared: '1' });
    expect(b.shared.at).toBe(a.shared.at);
    const p = h.post({ op: 'shared-fresh', api: 'cut-check', book: h.copyId, by: 'สมมติ' });
    expect(p.book.id).toBe(h.copyId);
    expect(p.shared.by).toBe('สมมติ');
  });

  it('เปิดได้เฉพาะไฟล์ในแท็บไฟล์เก็บ ส่งเลขไฟล์อื่นมา สคริปต์ไม่เปิด', () => {
    const h = moved();
    const before = h.opened.length;
    const r = h.get({ api: 'cut-check', book: 'OTHERFILE000000000000000099' });
    expect(r.error).toContain('ไม่พบไฟล์นี้');
    expect(h.opened.slice(before)).not.toContain('OTHERFILE000000000000000099');
    expect(h.post({ op: 'report-rows', refs: ['J1'], book: 'OTHERFILE000000000000000099' }).error).toContain('ไม่พบไฟล์นี้');
  });

  it('Export แถว Report ของออเดอร์เดือนเก่า อ่านจากไฟล์เก็บ', () => {
    const h = moved();
    const r = h.post({ op: 'report-rows', refs: ['J1'], book: h.copyId });
    expect(r.tabs.find((t) => t.sys === 'JST').rows).toHaveLength(1);
    expect(h.post({ op: 'report-rows', refs: ['J1'] }).tabs.find((t) => t.sys === 'JST').rows).toHaveLength(0);
  });

  it('ออเดอร์รายวันให้หน้า LOT/PO อ่านข้ามไฟล์ วันในช่วงทับนับครั้งเดียว', () => {
    const h = moved();
    const r = h.get({ api: 'cut-orders', from: '2026-04-20', to: '2026-05-05' });
    const lines = r.lines.map((l) => `${r.days[l[0]]}|${l[1]}|${l[3]}`).sort();
    expect(lines).toEqual([
      '2026-04-20|C1|1', '2026-04-27|X9|4', '2026-04-28|TF-1|3', '2026-04-30|J3|2', '2026-05-02|J4|1', '2026-05-03|C2|1',
    ]);
    expect(r.skipped.rows).toBe(1);   // แถวไม่มีวันที่นับจากไฟล์หลักที่เดียว
    /* ขอแค่เดือนใหม่ ไม่ต้องเปิดไฟล์เก็บ */
    const before = h.opened.length;
    h.get({ api: 'cut-orders', from: '2026-05-01', to: '2026-05-31' });
    expect(h.opened.slice(before)).toEqual([]);
  });

  it('เติมแถวไฟล์เก็บเองด้วยมือได้ สถานะว่างนับว่าย้ายแล้ว', () => {
    const h = harness();
    const id = 'HANDMADE0000000000000000042';
    h.books[id] = cloneBook(h.main, id, 'ทำเอง');
    h.books[id].getSheetByName(NAMES.tx).rows = h.main.getSheetByName(NAMES.tx).rows.map((r) => r.slice());
    h.books[id].getSheetByName(NAMES.tx).formulas = {};
    h.main.sheets.push(makeSheet('ไฟล์เก็บ', [['ตั้งแต่', 'ถึง', 'ชื่อไฟล์', 'ลิงก์'], ['2026-03-01', '2026-03-31', 'ทำเอง', `https://docs.google.com/spreadsheets/d/${id}/edit#gid=0`]]));
    const b = h.get({ api: 'cut-books' });
    expect(b.books.map((x) => x.id)).toEqual([id]);
    expect(b.main.from).toBe('2026-04-01');
    expect(h.get({ api: 'cut-check', book: id }).book.id).toBe(id);
  });
});

describe('cut-api.gs — ช่องในไฟล์ และสูตรแท็บ Transaction', () => {
  const SRC = (a, b) => `IMPORTRANGE("ต้นทางสมมติ","Upload!A${a}:J${b}")`;
  /* สูตรต่อก้อนแบบของจริง ย่อเหลือก้อนละ 4 แถว มีจุลภาคท้ายเหมือนสูตรของผู้ใช้ */
  const CHUNKED = `=VSTACK(\n ${SRC(1, 4)},\n ${SRC(5, 8)},\n ${SRC(9, 12)},\n)`;
  const SHORT = `=VSTACK(\n IMPORTRANGE("ต้นทางสมมติ","Upload!A1:J1"),\n ${SRC(5, 8)},\n ${SRC(9, 12)}\n)`;

  function moved() {
    const h = harness();
    h.main.getSheetByName(NAMES.tx).formulas = { '1,1': CHUNKED };
    h.until('copy');
    h.until('trim');
    return h;
  }

  /** วางสูตรใหม่แล้ว แท็บเหลือหัวตารางกับแถวตั้งแต่แถว 5 ของต้นทาง แถวที่สูตรเดิมใช้ค้างเป็นแถวว่าง */
  function pasted(h, maxRows = 5000) {
    const t = h.main.getSheetByName(NAMES.tx);
    t.formulas = { '1,1': SHORT };
    t.rows = [t.rows[0], ...t.rows.slice(4)];
    t.maxRows = maxRows;
    return t;
  }

  it('นับช่องทุกแท็บ ช่องว่างก็นับ', () => {
    const h = harness();
    const b = h.get({ api: 'cut-books' });
    expect(b.main.cells).toBe(h.main.sheets.reduce((n, sh) => n + sh.maxRows * sh.maxCols, 0));
    expect(b.main.limit).toBe(10000000);
  });

  it('ย้ายแล้ว ได้สูตรใหม่ที่ไม่ดึงก้อนที่อยู่ในไฟล์เก็บแล้ว แต่ยังดึงหัวตาราง', () => {
    const h = moved();
    const s = h.arc('space');
    expect(s.tip).toMatchObject({ row: 5, date: '2026-04-27', drop: 3, keep: KEEP, cut: '2026-04-24' });
    expect(s.tip.formula).toBe(SHORT);
    /* ยังไม่เคยย้าย ไม่มีสูตรแนะนำ แก้สูตรก่อนย้ายจะทำให้ไฟล์เก็บไม่มีรายการตัดของเดือนเก่า */
    const fresh = harness();
    fresh.main.getSheetByName(NAMES.tx).formulas = { '1,1': CHUNKED };
    expect(fresh.arc('space').tip).toBeNull();
  });

  it('สูตรเริ่มจากก้อนที่ยังใช้อยู่แล้ว ไม่แนะนำให้แก้', () => {
    const h = moved();
    pasted(h);
    const s = h.arc('space');
    expect(s.tip.formula).toBe('');
    expect(s.tip.row).toBe(2);
  });

  it('คืนช่องว่าง: คอลัมน์ว่างทางขวา แถวว่างเกินที่สูตรดึงได้ แท็บอื่นไม่แตะ ข้อมูลไม่หาย', () => {
    const h = moved();
    const t = pasted(h);
    const jstTab = h.main.getSheetByName(NAMES.jst);
    jstTab.maxRows = 3000;
    const log = h.main.getSheetByName('บันทึกการแก้');
    log.maxRows = 900;
    const before = JSON.stringify(h.main.sheets.map((sh) => sh.rows));
    const s = h.arc('space');
    expect(s.tabs.find((x) => x.key === 'tx').free).toBe(5000 * 26 - 10 * 10);
    expect(s.tabs.find((x) => x.tab === 'บันทึกการแก้')).toMatchObject({ key: '', free: 0 });
    const r = h.arc('shrink');
    expect(r.freed).toBe(s.free);
    expect([t.maxRows, t.maxCols]).toEqual([10, 10]);          // หัวตาราง 1 + ก้อน 4 + 4 + เผื่อ 1
    expect([jstTab.maxRows, jstTab.maxCols]).toEqual([1003, 13]);   // แถวที่มีข้อมูล 3 + เผื่อ 1,000
    expect([log.maxRows, log.maxCols]).toEqual([900, 26]);
    expect(JSON.stringify(h.main.sheets.map((sh) => sh.rows))).toBe(before);
    expect(h.arc('space').free).toBe(0);
  });

  it('ยังไม่แก้สูตร แท็บที่ดึงด้วยสูตรเก็บแถวไว้เท่าที่สูตรเดิมดึงได้ สูตรแบบอื่นไม่แตะเลย', () => {
    const h = moved();
    const t = h.main.getSheetByName(NAMES.tx);
    t.maxRows = 13;
    h.arc('shrink');
    expect([t.maxRows, t.maxCols]).toEqual([13, 10]);
    t.formulas = { '1,1': '=QUERY(สมมติ!A:J,"select *")' };
    t.maxCols = 26;
    const s = h.arc('space');
    expect(s.tabs.find((x) => x.key === 'tx')).toMatchObject({ odd: true, free: 0 });
    h.arc('shrink');
    expect([t.maxRows, t.maxCols]).toEqual([13, 26]);
  });
});

describe('cut-api.gs — สิทธิ์ Google Drive', () => {
  const DRIVE = 'https://www.googleapis.com/auth/drive';
  /** ScriptApp ที่บอกรายการสิทธิ์ที่บัญชีอนุญาตไว้ได้ แบบ Google หลังเปิดให้ติ๊กอนุญาตทีละข้อ */
  const scripted = (h0, scopes, seen = {}) => ({
    ...h0.env.ScriptApp,
    AuthMode: { FULL: 'FULL' },
    requireAllScopes: (m) => { seen.required = m; },
    getAuthorizationInfo: () => ({ getAuthorizedScopes: () => scopes }),
  });

  it('บัญชีที่ Deploy ยังไม่ได้อนุญาต Google Drive บอกวิธีแก้ ยังไม่ทำสำเนา ไม่มีงานค้าง', () => {
    const sm = sharedMocks();
    const h = harness({ env: { ScriptApp: scripted(sm, ['https://www.googleapis.com/auth/spreadsheets', 'https://www.googleapis.com/auth/drive.readonly']) } });
    const r = h.arc('copy');
    expect(r.error).toContain('allowArchive');
    expect(r.error).toContain('ติ๊กข้อ Google Drive');
    expect(h.copies).toEqual([]);
    expect(h.sm.store['arc-run']).toBeUndefined();
    expect(h.sm.store['arc-busy']).toBeUndefined();
  });

  it('Google ตอบว่าไม่ได้รับอนุญาตตอนทำสำเนา แปลเป็นวิธีแก้ ไม่ทิ้งงานค้าง', () => {
    const h = harness({ copyFails: `คุณไม่ได้รับอนุญาตให้เรียกใช้ DriveApp.File.makeCopy สิทธิ์ที่จำเป็นคือ ${DRIVE}` });
    const r = h.arc('copy');
    expect(r.error).toContain('allowArchive');
    expect(h.sm.store['arc-run']).toBeUndefined();
    expect(h.arc('plan').run).toBeNull();
  });

  it('allowArchive บังคับขอสิทธิ์ที่ขาด แล้วพิมพ์ผลลงบันทึก', () => {
    const sm = sharedMocks();
    const seen = {};
    const logs = [];
    const ok = harness({ env: { ScriptApp: scripted(sm, [DRIVE], seen), console: { log: (m) => logs.push(m) } } });
    expect(ok.gs.allowArchive()).toContain('สิทธิ์ Google Drive ครบ');
    expect(seen.required).toBe('FULL');
    expect(logs[0]).toContain('สิทธิ์ Google Drive ครบ');
    const no = harness({ env: { ScriptApp: scripted(sm, ['https://www.googleapis.com/auth/drive.readonly']), console: { log: () => {} } } });
    expect(no.gs.allowArchive()).toContain('ยังไม่ได้สิทธิ์แก้ไฟล์');
  });
});
