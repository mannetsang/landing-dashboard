'use strict';
const ExcelJS = require('exceljs');
const { TIPS } = require('../public/tips.js');
// Header-cell note text: TIPS.export first, then the matching Scorecard tooltip.
const headerTip = (k) => (TIPS.export && TIPS.export[k]) || (TIPS.scorecard && TIPS.scorecard[k]) || '';

const COLUMNS = [
  ['page', 'Page', 'text'], ['url', 'URL', 'text'],
  ['clicks', 'GSC clicks', 'int'], ['clicksChange', 'Clicks change vs prev.', 'pct'],
  ['impressions', 'GSC impressions', 'int'], ['impressionsChange', 'Impressions change vs prev.', 'pct'],
  ['ctr', 'CTR', 'pct'], ['position', 'Avg position', 'dec'], ['positionChange', 'Position change (neg = better)', 'dec'],
  ['quickWins', 'Quick-win queries (pos 4-20)', 'int'], ['topQuickWin', 'Top quick-win query', 'text'],
  ['sessions', 'GA4 sessions', 'int'], ['sessionsChange', 'Sessions change vs prev.', 'pct'],
  ['organicShare', 'Organic Search share of sessions', 'pct'], ['engagementRate', 'Engagement rate', 'pct'],
  ['revenue', 'Revenue', 'money'], ['revenuePrev', 'Revenue (previous period)', 'money'], ['revenueChange', 'Revenue change vs prev.', 'pct'],
  ['purchases', 'GA4 purchases', 'int'], ['purchasesChange', 'Purchases change vs prev.', 'pct'],
  ['convRate', 'Conversion rate (purchases / sessions)', 'pct2'], ['revenuePerSession', 'Revenue per session', 'money'],
  ['mcProducts', 'Merchant products on page', 'int'], ['mcIssues', 'Products disapproved/limited', 'int'],
  ['mcClicks', 'Merchant clicks', 'int'], ['mcImpressions', 'Merchant impressions', 'int'],
];

// Google Ads campaigns (site-wide, from GA4's Google Ads link): [key, label, type, tip key in TIPS.ads, needs cost data]
const ADS_COLUMNS = [
  ['campaign', 'Campaign', 'text', 'campaign'], ['sessions', 'Sessions', 'int', 'colSessions'], ['prevSessions', 'Sessions (previous period)', 'int', 'colSessionsChange'],
  ['adClicks', 'Ad clicks', 'int', 'colAdClicks', true], ['cost', 'Cost', 'money', 'colCost', true], ['cpc', 'CPC', 'money', 'colCpc', true],
  ['purchases', 'Purchases', 'int', 'colPurchases'], ['revenue', 'Revenue', 'money', 'colRevenue'],
  ['roas', 'ROAS (revenue / cost)', 'dec', 'colRoas', true], ['costPerPurchase', 'Cost per purchase', 'money', 'colCostPerPurchase', true],
  ['convRate', 'Conv. rate', 'pct', 'colConvRate'], ['trackedSessions', 'Sessions on tracked pages', 'int', 'colTracked'], ['topPagesText', 'Top landing pages', 'text', 'colTopPages'],
];
// Change columns get green (better) / red (worse) text in Excel; the sign stays, so colour is never the only cue.
// positionChange: lower is better.
const CHANGE_COLS = { clicksChange: 1, impressionsChange: 1, sessionsChange: 1, revenueChange: 1, purchasesChange: 1, positionChange: -1 };
const GOOD = 'FF24693F', BAD = 'FFA8231B';
function changeColor(k, v) {
  const dir = CHANGE_COLS[k];
  if (!dir || v == null || !isFinite(v)) return null;
  const eps = k === 'positionChange' ? 0.05 : 0.005;
  if (Math.abs(v) < eps) return null;
  return v * dir > 0 ? GOOD : BAD;
}
const adsTip = (k) => { const c = ADS_COLUMNS.find((x) => x[0] === k); return (c && TIPS.ads && TIPS.ads[c[3]]) || ''; };
const adsRows = (a) => a.campaigns.map((r) => ({ ...r, topPagesText: r.topPages.map((p) => `${p.label || p.path} (${p.sessions})`).join('; ') }));
function adsHeading(a) {
  if (!a) return 'Google Ads campaigns: GA4 unavailable, no Ads data (no estimates).';
  if (a.mode === 'none') return 'Google Ads campaigns: Google Ads is not linked to GA4 (or no ads ran), so there is no Ads data for these dates.';
  if (a.mode === 'channels') return 'Paid Google campaigns (UTM), whole site. Google Ads is not linked to GA4, so cost, ad clicks, CPC, ROAS and cost per purchase are blank.';
  return `Google Ads campaigns (GA4 · Google Ads link). ${a.scope}`;
}

function csv(sc) {
  const esc = (v) => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const fmt = (v, t) => (v == null ? '' : t === 'pct' || t === 'pct2' ? (v * 100).toFixed(2) + '%' : t === 'dec' ? Number(v).toFixed(2) : t === 'money' ? Number(v).toFixed(2) : v);
  const lines = [[`Superhairpieces landing pages scorecard, ${sc.range.start} to ${sc.range.end} (previous: ${sc.range.prevStart} to ${sc.range.prevEnd})`]];
  lines.push(COLUMNS.map((c) => c[1]));
  for (const r of sc.rows) lines.push(COLUMNS.map(([k, , t]) => fmt(r[k], t)));
  const pending = Object.values(sc.sources).filter((s) => !s.ok).map((s) => `${s.name}: access pending / unavailable (blank cells)`);
  if (pending.length) lines.push([], ...pending.map((p) => [p]));
  const a = sc.ads;
  lines.push([], [adsHeading(a)]);
  if (a && a.mode !== 'none') {
    lines.push(ADS_COLUMNS.map((c) => c[1]));
    for (const r of adsRows(a)) lines.push(ADS_COLUMNS.map(([k, , t]) => fmt(r[k], t)));
    const t = a.totals.current;
    lines.push(ADS_COLUMNS.map(([k, , ty]) => (k === 'campaign' ? 'Total' : k === 'prevSessions' ? fmt(a.totals.previous.sessions, ty) : k === 'topPagesText' || k === 'trackedSessions' ? '' : fmt(t[k], ty))));
  }
  return '\ufeff' + lines.map((l) => l.map(esc).join(',')).join('\r\n');
}

async function xlsx(sc) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SHP Landing Dashboard';
  const ws = wb.addWorksheet('Scorecard', { views: [{ state: 'frozen', ySplit: 2, xSplit: 1 }] });
  ws.addRow([`Superhairpieces landing pages scorecard: ${sc.range.start} to ${sc.range.end} (previous period ${sc.range.prevStart} to ${sc.range.prevEnd})`]).font = { bold: true };
  const head = ws.addRow(COLUMNS.map((c) => c[1]));
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2E2A26' } }; c.alignment = { wrapText: true, vertical: 'middle' }; });
  head.height = 32;
  COLUMNS.forEach(([k], i) => { const t = headerTip(k); if (t) head.getCell(i + 1).note = t; });
  for (const r of sc.rows) {
    const row = ws.addRow(COLUMNS.map(([k]) => (r[k] == null ? null : r[k])));
    COLUMNS.forEach(([k], i) => { const c = changeColor(k, r[k]); if (c) row.getCell(i + 1).font = { color: { argb: c }, bold: true }; });
  }
  COLUMNS.forEach(([k, , t], i) => {
    const col = ws.getColumn(i + 1);
    col.width = k === 'url' ? 48 : k === 'page' ? 28 : k === 'topQuickWin' ? 30 : 14;
    col.numFmt = { int: '#,##0', pct: '0.0%', pct2: '0.00%', dec: '0.00', money: `"${sc.currency === 'USD' ? '$' : ''}"#,##0.00` }[t] || '@';
  });
  ws.autoFilter = { from: { row: 2, column: 1 }, to: { row: 2, column: COLUMNS.length } };
  const pending = Object.values(sc.sources).filter((s) => !s.ok);
  if (pending.length) {
    ws.addRow([]);
    for (const s of pending) ws.addRow([`${s.name}: access pending / unavailable. Cells left blank (no estimates).`]).font = { italic: true, color: { argb: 'FF8A5A00' } };
  }
  adsSheet(wb, sc);
  return wb.xlsx.writeBuffer();
}

function adsSheet(wb, sc) {
  const a = sc.ads;
  const ws = wb.addWorksheet('Google Ads campaigns', { views: [{ state: 'frozen', ySplit: 3, xSplit: 1 }] });
  ws.addRow([`Google Ads results: ${sc.range.start} to ${sc.range.end} (previous period ${sc.range.prevStart} to ${sc.range.prevEnd})`]).font = { bold: true };
  ws.addRow([adsHeading(a)]).font = { italic: true };
  if (!a || a.mode === 'none') return;
  const head = ws.addRow(ADS_COLUMNS.map((c) => c[1]));
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2E2A26' } }; c.alignment = { wrapText: true, vertical: 'middle' }; });
  head.height = 32;
  ADS_COLUMNS.forEach(([k], i) => { const t = adsTip(k); if (t) head.getCell(i + 1).note = t; });
  for (const r of adsRows(a)) ws.addRow(ADS_COLUMNS.map(([k]) => (r[k] == null ? null : r[k])));
  const t = a.totals.current;
  ws.addRow(ADS_COLUMNS.map(([k]) => (k === 'campaign' ? 'Total' : k === 'prevSessions' ? a.totals.previous.sessions : k === 'topPagesText' || k === 'trackedSessions' ? null : t[k] == null ? null : t[k]))).font = { bold: true };
  ADS_COLUMNS.forEach(([k, , ty], i) => {
    const col = ws.getColumn(i + 1);
    col.width = k === 'campaign' ? 34 : k === 'topPagesText' ? 60 : 14;
    col.numFmt = { int: '#,##0', pct: '0.00%', dec: '0.00"×"', money: `"${sc.currency === 'USD' ? '$' : ''}"#,##0.00` }[ty] || '@';
  });
  ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: ADS_COLUMNS.length } };
}

module.exports = { csv, xlsx, COLUMNS, headerTip, ADS_COLUMNS, adsTip, changeColor };
