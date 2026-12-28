/**
 * @file daily-mail.js — หน้าตาอีเมลสรุปงานส่งออกประจำวัน (อังกฤษ / ไทย)
 *
 * DailyMail.page(d, l, {logo, pad}) → หน้า HTML เต็มฉบับ · html(…) = เฉพาะเนื้อ (คัดลอกไปวางใน Gmail) · subject · preheader · text = ฉบับตัวหนังสือล้วน
 *   d = DailyCore.mail(…): {date, t: เวลาของตัวเลข ms, car: [{n, h, w, p, x}], ch: {ช่องทาง: ออเดอร์}, pcs, hist: [[วัน, ยอด]], note, rev, miss: [ขนส่งที่ไฟล์ยังไม่มา], src: [[ที่มา, ออเดอร์, เวลา ms]]}
 * ตารางซ้อน + สไตล์ในบรรทัด เพราะ Gmail / Outlook ไม่อ่านไฟล์สไตล์ · กว้างสุด 640px มือถือย่อเอง · สีที่ตารางใช้คงที่ ไม่ตามโหมดมืดของแอป
 * แถวขนส่งรวมกันต้องเท่ากับยอดรวมเสมอ (อีเมลแบบเดิมรวมไม่ตรง)
 */
(function (G) {
  'use strict';

  const T = {
    en: { title: 'Daily outbound report', at: 'Status at {t}, Bangkok time', h: 'Handed over', w: 'Awaiting pickup', p: 'Still to pack', x: 'Cancelled',
      all: 'Total orders', pcs: 'Pieces', avg: '7-day average', y: 'vs yesterday', rate: '{p} of all orders', same: 'same as yesterday', perday: 'orders a day', perorder: '{n} per order',
      need: 'Needs attention', none: 'Nothing outstanding. Every order is with its carrier.', car: 'By carrier', carrier: 'Carrier', orders: 'Orders', tot: 'Total', ch: 'By sales channel', trend: 'Last 7 days', note: 'Note from the team',
      def: 'How to read this', d: ['Handed over: the carrier has scanned the parcel.', 'Awaiting pickup: packed and waiting for the carrier to collect.', 'Still to pack: not finished in the warehouse yet.', 'Cancelled: not shipped. An order cancelled and then reissued counts once, as shipped.'],
      src: 'Sources', by: 'Prepared by the Outbound team. Reply to this email with any questions.', rev: 'Revised', revt: 'This replaces the report sent earlier today.',
      hp: '{p} orders are still to pack, {w} are waiting for pickup.', hw: 'All {n} orders are packed. {w} are waiting for pickup.', hd: 'All {n} orders are with the carriers.', h0: 'No pickup yet, {n} orders waiting', part: 'Partly collected, {n} orders still waiting', partd: '{c} {w} of {n}',
      canc: '{n} orders cancelled, {p} of the day', cancd: 'Highest rate: {c} at {p}.', pack: '{n} orders still to pack', subj: 'Daily outbound report, {d}: ', s1: '{a} orders, {w} awaiting pickup', s2: '{a} orders, all shipments handed over', s3: '{a} orders, {p} still to pack', pick: 'Customer pickup', none2: 'No carrier yet',
      miss: 'Not included yet: {c}', missd: 'Figures will change when these files arrive.' },
    th: { title: 'สรุปงานส่งออกประจำวัน', at: 'สถานะ ณ เวลา {t} น.', h: 'ขนส่งรับไปแล้ว', w: 'รอขนส่งมารับ', p: 'ยังแพ็กไม่เสร็จ', x: 'ยกเลิก',
      all: 'ออเดอร์ทั้งหมด', pcs: 'จำนวนชิ้น', avg: 'เฉลี่ย 7 วัน', y: 'จากเมื่อวาน', rate: '{p} ของทั้งหมด', same: 'เท่าเมื่อวาน', perday: 'ออเดอร์ต่อวัน', perorder: '{n} ชิ้นต่อออเดอร์',
      need: 'เรื่องที่ต้องตาม', none: 'ไม่มีงานค้าง ขนส่งรับไปครบทุกออเดอร์', car: 'แยกตามขนส่ง', carrier: 'ขนส่ง', orders: 'ออเดอร์', tot: 'รวม', ch: 'แยกตามช่องทางขาย', trend: '7 วันล่าสุด', note: 'หมายเหตุจากทีม',
      def: 'ความหมายของแต่ละช่อง', d: ['ขนส่งรับไปแล้ว: ขนส่งสแกนรับพัสดุแล้ว', 'รอขนส่งมารับ: แพ็กเสร็จแล้ว รอรถขนส่ง', 'ยังแพ็กไม่เสร็จ: ยังทำอยู่ในคลัง', 'ยกเลิก: ไม่ได้ส่ง ส่วนใบที่ยกเลิกแล้วออกใหม่ นับเป็นออเดอร์เดียวที่ส่งแล้ว'],
      src: 'ที่มาของตัวเลข', by: 'จัดทำโดยทีม Outbound สอบถามตอบกลับอีเมลนี้ได้เลย', rev: 'ฉบับแก้ไข', revt: 'ใช้แทนฉบับที่ส่งก่อนหน้านี้ของวันนี้',
      hp: 'ยังแพ็กไม่เสร็จ {p} ออเดอร์ และรอขนส่งรับ\u00a0{w}', hw: 'แพ็กครบ {n} ออเดอร์แล้ว รอขนส่งรับ\u00a0{w}', hd: 'ขนส่งรับไปครบทั้ง {n} ออเดอร์แล้ว', h0: 'ขนส่งยังไม่เข้ารับ รออยู่ {n} ออเดอร์', part: 'ขนส่งรับไปบางส่วน ยังรออยู่ {n} ออเดอร์', partd: '{c} {w} จาก {n}',
      canc: 'ยกเลิก {n} ออเดอร์ คิดเป็น {p} ของวัน', cancd: 'สัดส่วนสูงสุดคือ {c} {p}', pack: 'ยังแพ็กไม่เสร็จ {n} ออเดอร์', subj: 'สรุปงานส่งออก {d}: ', s1: '{a} ออเดอร์ รอขนส่งรับ {w}', s2: '{a} ออเดอร์ ขนส่งรับไปครบแล้ว', s3: '{a} ออเดอร์ ยังแพ็กไม่เสร็จ {p}', pick: 'ลูกค้ามารับเอง', none2: 'ยังไม่ระบุขนส่ง',
      miss: 'ยังไม่รวม {c}', missd: 'ตัวเลขจะเปลี่ยนเมื่อได้ไฟล์ครบ' }
  };
  const C = { ink: '#0B1B33', sky: '#A9BBD6', h: '#0E9F78', w: '#F2A900', x: '#D1435B', p: '#8593A8', tx: '#14213A', mu: '#57667E', ln: '#E1E7EF', bg: '#F4F6FA', page: '#E8ECF2' };
  const FF = "font-family:'Segoe UI','Leelawadee UI','Helvetica Neue','Noto Sans Thai',Arial,sans-serif;";
  const css = '@media (max-width:480px){.g{padding-left:16px!important;padding-right:16px!important}}';
  const n0 = (v) => Math.round(v).toLocaleString('en-US'), pc = (a, b) => { const v = b ? a / b * 100 : 0; return (v === 0 || v === 100 || (v >= 10 && v < 99) ? Math.round(v) : Math.min(99.9, v).toFixed(1)) + '%'; };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fill = (s, o) => s.replace(/\{(\w)\}/g, (m, k) => o[k]).replace(/(^|[^\d,.])1 orders\b/g, '$11 order').replace(/(^|[^\d,.])1 are\b/g, '$11 is');
  const dt = (d, l, o) => new Date(d + 'T12:00:00Z').toLocaleDateString(l === 'th' ? 'th-TH-u-ca-gregory' : 'en-GB', Object.assign({ timeZone: 'UTC' }, o));
  /** เวลาไทย · ไม่ใช่วันเดียวกับรายงาน = บอกวันด้วย */
  const tm = (t, d, l) => { const s = new Date(t + 7 * 36e5).toISOString(), day = s.slice(0, 10); return (day === d ? '' : dt(day, l, { day: 'numeric', month: 'short' }) + ', ') + s.slice(11, 16); };
  const tb = (inner, a) => '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"' + (a || '') + '>' + inner + '</table>';

  function sums(d) {
    const s = { h: 0, w: 0, p: 0, x: 0 }; d.car.forEach((c) => { ['h', 'w', 'p', 'x'].forEach((k) => { s[k] += c[k]; }); });
    s.net = s.h + s.w + s.p; s.all = s.net + s.x; return s;
  }
  const headline = (s, t) => fill(s.p ? t.hp : s.w ? t.hw : t.hd, { n: n0(s.net), w: n0(s.w), p: n0(s.p) });
  function subject(d, l) {
    const t = T[l], s = sums(d); return (d.rev ? '[' + t.rev + '] ' : '') + fill(t.subj, { d: dt(d.date, l, { day: 'numeric', month: 'short', year: 'numeric' }) }) + fill(s.p ? t.s3 : s.w ? t.s1 : t.s2, { a: n0(s.all), w: n0(s.w), p: n0(s.p) });
  }
  /** แถบสี: ส่วนที่เป็น 0 ไม่วาด ส่วนที่น้อยมากยังเห็น */
  function bar(parts, h) {
    const tot = parts.reduce((a, p) => a + p[0], 0), l = parts.filter((p) => p[0] > 0); if (!tot) return '';
    return tb('<tr>' + l.map((p) => '<td width="' + Math.max(1, p[0] / tot * 100).toFixed(2) + '%" height="' + h + '" bgcolor="' + p[1] + '" style="height:' + h + 'px;line-height:' + h + 'px;font-size:0;background:' + p[1] + '">&nbsp;</td>').join('') + '</tr>', ' style="table-layout:fixed"');
  }
  const name = (c, t) => (c === '@pick' ? t.pick : c === '@none' ? t.none2 : c);

  function alerts(d, s, t) {
    const a = [], big = d.car.filter((c) => c.h + c.w + c.p > 0), none = big.filter((c) => c.w > 0 && !c.h && c.n !== '@pick'), some = big.filter((c) => c.h && c.w).sort((x, y) => y.w - x.w);
    if (d.miss && d.miss.length) a.push([C.x, fill(t.miss, { c: d.miss.join(', ') }), t.missd]);
    if (s.p) a.push([C.x, fill(t.pack, { n: n0(s.p) }), big.filter((c) => c.p).sort((x, y) => y.p - x.p).map((c) => name(c.n, t) + ' ' + n0(c.p)).join(', ')]);
    if (none.length) a.push([C.w, fill(t.h0, { n: n0(none.reduce((x, c) => x + c.w, 0)) }), none.sort((x, y) => y.w - x.w).map((c) => name(c.n, t) + ' ' + n0(c.w)).join(', ')]);
    if (some.length) a.push([C.w, fill(t.part, { n: n0(some.reduce((x, c) => x + c.w, 0)) }), some.map((c) => fill(t.partd, { c: name(c.n, t), w: n0(c.w), n: n0(c.w + c.h) })).join(', ')]);
    if (s.x) { const m = d.car.filter((c) => c.x && c.x + c.h + c.w + c.p >= 50).map((c) => ({ n: name(c.n, t), a: c.x, b: c.x + c.h + c.w + c.p })).sort((x, y) => y.a / y.b - x.a / x.b)[0]; a.push([C.p, fill(t.canc, { n: n0(s.x), p: pc(s.x, s.all) }), m ? fill(t.cancd, { c: m.n, p: pc(m.a, m.b) }) : '']); }
    return a;
  }

  function html(d, l, o) {
    o = o || {}; const t = T[l], s = sums(d), y = d.hist[d.hist.length - 1], prev = y && Date.parse(d.date) - Date.parse(y[0]) === 864e5 ? y[1] : 0, avg = d.hist.length > 4 ? d.hist.reduce((a, x) => a + x[1], 0) / d.hist.length : 0;
    const P = 'padding:0 28px;', H = (x) => '<tr><td class="g" style="' + P + 'padding-top:30px;padding-bottom:10px;' + FF + 'font-size:18px;line-height:24px;font-weight:700;color:' + C.tx + '">' + x + '</td></tr>';
    const logo = o.logo ? '<img src="' + o.logo + '" alt="HORIZON" width="100" height="26" style="display:block;border:0;width:100px;height:26px;color:#FFFFFF;' + FF + 'font-size:18px;font-weight:700">' : '<span style="' + FF + 'font-size:19px;font-weight:700;color:#FFFFFF">HORIZON</span>';
    let b = '';

    /* หัว: เส้นขอบฟ้า = ความคืบหน้าของวัน */
    b += '<tr><td bgcolor="' + C.ink + '" style="background:' + C.ink + '">' + tb(
      '<tr><td class="g" style="padding:22px 28px 0">' + tb('<tr><td>' + logo + '</td><td align="right" style="' + FF + 'font-size:14px;line-height:20px;color:' + C.sky + '">' + t.title + '</td></tr>') + '</td></tr>' +
      '<tr><td class="g" style="padding:34px 28px 0;' + FF + 'font-size:15px;line-height:22px;color:' + C.sky + '">' + dt(d.date, l, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + (d.rev ? ' <span style="color:#FFD166;font-weight:700">' + t.rev + '</span>' : '') + '</td></tr>' +
      '<tr><td class="g" style="padding:6px 28px 0;' + FF + 'font-size:31px;line-height:39px;font-weight:700;color:#FFFFFF">' + headline(s, t) + '</td></tr>' +
      '<tr><td class="g" style="padding:10px 28px 26px;' + FF + 'font-size:14px;line-height:20px;color:' + C.sky + '">' + fill(t.at, { t: tm(d.t, d.date, l) }) + (d.rev ? '. ' + t.revt : '') + '</td></tr>') + '</td></tr>';
    b += '<tr><td>' + bar([[s.h, C.h], [s.w, C.w], [s.p, C.p]], 16) + '</td></tr>';
    b += '<tr><td class="g" style="padding:16px 28px 20px">' + tb('<tr>' + [['h', s.h], ['w', s.w], ['p', s.p]].map((x) => '<td width="33.33%" valign="top" style="' + FF + 'color:' + C.tx + '">' +
      '<div style="font-size:32px;line-height:38px;font-weight:700;' + (x[1] ? '' : 'color:' + C.p) + '">' + n0(x[1]) + '</div>' +
      '<div style="font-size:13.5px;line-height:19px;color:' + C.tx + '"><span style="display:inline-block;width:10px;height:10px;background:' + C[x[0]] + ';font-size:0">&nbsp;</span>&nbsp; ' + t[x[0]] + '</div><div style="font-size:13px;line-height:18px;color:' + C.mu + '">' + pc(x[1], s.net) + '</div></td>').join('') + '</tr>', ' style="table-layout:fixed"') + '</td></tr>';

    /* ตัวเลขรอง */
    const df = prev ? (s.all - prev) / prev * 100 : 0, k = [[t.all, n0(s.all), !prev || (d.miss && d.miss.length) ? '' : Math.abs(df) < 0.5 ? t.same : (df > 0 ? '▲ ' : '▼ ') + Math.abs(df).toFixed(0) + '% ' + t.y], [t.x, n0(s.x), fill(t.rate, { p: pc(s.x, s.all) })]];
    if (d.pcs) k.push([t.pcs, n0(d.pcs), fill(t.perorder, { n: (d.pcs / Math.max(1, s.net)).toFixed(1) })]); if (avg) k.push([t.avg, n0(avg), t.perday]);
    b += '<tr><td class="g" bgcolor="' + C.bg + '" style="background:' + C.bg + ';padding:16px 28px">' + tb('<tr>' + k.map((x) => '<td valign="top" width="' + (100 / k.length).toFixed(2) + '%" style="' + FF + 'padding-right:8px;color:' + C.tx + '"><div style="font-size:20px;line-height:27px;font-weight:700">' + x[1] + '</div><div style="font-size:12.5px;line-height:17px">' + x[0] + '</div><div style="font-size:12px;line-height:16px;color:' + C.mu + '">' + x[2] + '</div></td>').join('') + '</tr>', ' style="table-layout:fixed"') + '</td></tr>';

    /* หมายเหตุ + ต้องตาม */
    if (d.note) b += H(t.note) + '<tr><td class="g" style="' + P + '"><div style="' + FF + 'font-size:15px;line-height:23px;color:' + C.tx + '">' + esc(d.note).replace(/\n/g, '<br>') + '</div></td></tr>';
    const al = alerts(d, s, t); b += H(t.need) + '<tr><td class="g" style="' + P + '">' + (al.length ? tb(al.map((a, i) => '<tr><td width="22" valign="top" style="padding:' + (i ? 11 : 4) + 'px 0 11px;' + (i ? 'border-top:1px solid ' + C.ln : '') + '"><div style="width:10px;height:10px;margin-top:6px;background:' + a[0] + ';font-size:0;line-height:10px">&nbsp;</div></td><td style="padding:' + (i ? 11 : 4) + 'px 0 11px;' + (i ? 'border-top:1px solid ' + C.ln + ';' : '') + FF + 'font-size:15px;line-height:22px;color:' + C.tx + '"><b style="font-weight:600">' + esc(a[1]) + '</b>' + (a[2] ? '<br><span style="font-size:13.5px;line-height:20px;color:' + C.mu + '">' + esc(a[2]) + '</span>' : '') + '</td></tr>').join('')) : '<div style="' + FF + 'font-size:15px;line-height:23px;color:' + C.tx + '">' + t.none + '</div>') + '</td></tr>';

    /* ขนส่ง */
    const L = d.car.map((c) => Object.assign({ all: c.h + c.w + c.p + c.x }, c)).filter((c) => c.all).sort((x, y) => (x.n === '@none') - (y.n === '@none') || y.all - x.all), mx = Math.max.apply(null, L.map((c) => c.all)), cols = ['h', 'w'].concat(s.p ? ['p'] : []).concat(['x']);
    const nt = (v, st) => '<td align="right" valign="top" style="' + FF + 'font-variant-numeric:tabular-nums;font-size:15px;line-height:20px;' + st + '">' + v + '</td>', wd = s.p ? 14 : 16;
    const th = (x, st) => '<td ' + st + ' valign="bottom" style="' + FF + 'font-size:12.5px;line-height:16px;color:' + C.mu + ';padding:0 0 8px 6px;border-bottom:1px solid ' + C.tx + '">' + x + '</td>';
    b += H(t.car) + '<tr><td class="g" style="' + P + '">' + tb('<tr>' + th(t.carrier, 'align="left"').replace('8px 6px', '8px 0') + [t.orders].concat(cols.map((c) => t[c])).map((x) => th(x, 'align="right" width="' + wd + '%"')).join('') + '</tr>' +
      L.map((c) => '<tr><td style="padding:10px 0 11px;border-bottom:1px solid ' + C.ln + ';' + FF + 'font-size:15px;line-height:20px;color:' + C.tx + '">' + esc(name(c.n, t)) + '<table role="presentation" width="' + Math.max(3, c.all / mx * 92).toFixed(1) + '%" cellpadding="0" cellspacing="0" border="0" style="margin-top:6px"><tr><td>' + bar([[c.h, C.h], [c.w, C.w], [c.p, C.p], [c.x, C.x]], 5) + '</td></tr></table></td>' +
        nt('<b>' + n0(c.all) + '</b>', 'padding:10px 0 0 6px;color:' + C.tx + ';border-bottom:1px solid ' + C.ln) + cols.map((q) => nt(c[q] ? n0(c[q]) : '–', 'padding:10px 0 0 6px;border-bottom:1px solid ' + C.ln + ';color:' + (c[q] ? C.tx : '#A3AFC0'))).join('') + '</tr>').join('') +
      '<tr><td style="padding:12px 0;' + FF + 'font-size:15px;line-height:20px;font-weight:700;color:' + C.tx + '">' + t.tot + '</td>' + [s.all].concat(cols.map((c) => s[c])).map((v) => nt('<b>' + n0(v) + '</b>', 'padding:12px 0 12px 6px;color:' + C.tx)).join('') + '</tr>') + '</td></tr>';

    /* ช่องทางขาย + 7 วัน: จอกว้างอยู่ข้างกัน มือถือเรียงลงมา */
    const ch = Object.keys(d.ch || {}).map((c) => [c, d.ch[c]]).sort((x, y) => y[1] - x[1]), cm = ch.length ? ch[0][1] : 0, ct = ch.reduce((a, x) => a + x[1], 0), days = d.hist.concat([[d.date, s.all]]).slice(-7), dm = Math.max.apply(null, days.map((x) => x[1]));
    const box = (ti, inner) => '<div style="display:inline-block;width:100%;max-width:270px;vertical-align:top;margin:0 22px 0 0">' + tb('<tr><td style="padding:30px 0 12px;' + FF + 'font-size:18px;line-height:24px;font-weight:700;color:' + C.tx + '">' + ti + '</td></tr><tr><td>' + inner + '</td></tr>') + '</div>';
    const cb = ch.length ? box(t.ch, tb(ch.map((x) => '<tr><td width="74" style="' + FF + 'font-size:14px;line-height:20px;padding:5px 0;color:' + C.tx + '">' + esc(x[0]) + '</td><td style="padding:5px 8px">' + '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="' + Math.max(2, x[1] / cm * 100).toFixed(1) + '%"><tr><td height="12" bgcolor="#3F6FB5" style="height:12px;line-height:12px;font-size:0;background:#3F6FB5">&nbsp;</td></tr></table></td><td width="42" align="right" style="' + FF + 'font-size:14px;line-height:20px;font-weight:600;color:' + C.tx + '">' + n0(x[1]) + '</td><td width="38" align="right" style="' + FF + 'font-size:12.5px;line-height:20px;color:' + C.mu + '">' + pc(x[1], ct) + '</td></tr>').join(''))) : '';
    const tr = days.length > 2 ? box(t.trend, tb('<tr>' + days.map((x, i) => '<td valign="bottom" align="center" style="padding:0 3px;' + FF + 'font-size:11.5px;line-height:16px;color:' + (i === days.length - 1 ? C.tx : C.mu) + ';font-weight:' + (i === days.length - 1 ? 700 : 400) + '">' + n0(x[1]) + tb('<tr><td height="' + Math.round(x[1] / dm * 92) + '" bgcolor="' + (i === days.length - 1 ? C.ink : '#B9C7DB') + '" style="height:' + Math.round(x[1] / dm * 92) + 'px;font-size:0;line-height:0;background:' + (i === days.length - 1 ? C.ink : '#B9C7DB') + '">&nbsp;</td></tr>') + '</td>').join('') + '</tr><tr>' + days.map((x, i) => '<td align="center" style="padding:5px 0 0;' + FF + 'font-size:12px;line-height:16px;color:' + (i === days.length - 1 ? C.tx : C.mu) + ';font-weight:' + (i === days.length - 1 ? 700 : 400) + '">' + dt(x[0], l, { weekday: 'short' }) + '<br>' + (+x[0].slice(8)) + '</td>').join('') + '</tr>', ' style="table-layout:fixed"')) : '';
    if (cb || tr) b += '<tr><td class="g" style="' + P + 'font-size:0">' + cb + tr + '</td></tr>';

    /* ท้าย */
    b += '<tr><td class="g" style="padding:34px 28px 0">' + tb('<tr><td style="border-top:1px solid ' + C.ln + ';padding-top:16px;' + FF + 'font-size:12.5px;line-height:19px;color:' + C.mu + '"><b style="color:' + C.tx + '">' + t.def + '</b><br>' + t.d.join('<br>') + '<br><br><b style="color:' + C.tx + '">' + t.src + '</b><br>' + d.src.map((x) => esc(x[0]) + ' ' + n0(x[1]) + ' ' + t.orders.toLowerCase() + (x[2] ? ' (' + tm(x[2], d.date, l) + ')' : '')).join('<br>') + '</td></tr>') + '</td></tr>';
    b += '<tr><td class="g" style="padding:18px 28px 28px;' + FF + 'font-size:13.5px;line-height:20px;color:' + C.tx + '">' + t.by + '</td></tr>';
    const pre = al.length ? al[0][1] + '. ' + al[0][2] : t.none;
    return '<div style="display:none;max-height:0;overflow:hidden;font-size:0;line-height:0;color:' + C.page + '">' + esc(pre) + '</div>' + tb('<tr><td align="center" style="padding:' + (o.pad == null ? 24 : o.pad) + 'px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#FFFFFF" style="max-width:640px;background:#FFFFFF;text-align:left">' + b + '</table></td></tr>', ' bgcolor="' + C.page + '" style="background:' + C.page + '"');
  }
  const preheader = (d, l) => { const t = T[l], a = alerts(d, sums(d), t); return a.length ? a[0][1] + '. ' + a[0][2] : t.none; };
  const page = (d, l, o) => '<!DOCTYPE html><html lang="' + l + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>' + esc(subject(d, l)) + '</title><style>' + css + '</style></head><body style="margin:0;padding:0;background:' + C.page + '">' + html(d, l, o) + '</body></html>';
  /** ฉบับตัวหนังสือล้วน: โปรแกรมเมลที่ปิดภาพ / อ่านออกเสียง */
  function text(d, l) {
    const t = T[l], s = sums(d), q = (n, v) => n + ': ' + n0(v);
    return [t.title + ' ' + dt(d.date, l, { day: 'numeric', month: 'long', year: 'numeric' }), headline(s, t), fill(t.at, { t: tm(d.t, d.date, l) }), '', q(t.all, s.all), q(t.h, s.h), q(t.w, s.w), q(t.p, s.p), q(t.x, s.x)].concat(d.note ? ['', t.note + ': ' + d.note] : [], ['', t.car],
      d.car.filter((c) => c.h + c.w + c.p + c.x).sort((a, b) => b.h + b.w + b.p + b.x - a.h - a.w - a.p - a.x).map((c) => q(name(c.n, t), c.h + c.w + c.p + c.x)), ['', t.by]).join('\n');
  }
  G.DailyMail = { page, html, text, css, subject, preheader, sums, n0, esc, dt, tm };
})(typeof window !== 'undefined' ? window : globalThis);
