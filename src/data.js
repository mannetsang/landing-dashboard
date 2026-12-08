'use strict';
const cfg = require('../config/pages.json');
const g = require('./google');
const { cached } = require('./cache');
const { addDays, torontoToday } = require('./dates');
const insights = require('../public/insights');

const ORIGIN = cfg.siteOrigin.replace(/\/$/, '');
const HOST_RE = new URL(ORIGIN).host.replace(/^www\./, '').replace(/\./g, '\\.');
const SA = process.env.SERVICE_ACCOUNT_EMAIL || 'landing-dashboard@shp-outreach-desk.iam.gserviceaccount.com';

const normPath = (p) => {
  let s = String(p || '').split(/[?#]/)[0].toLowerCase();
  if (s.length > 1) s = s.replace(/\/+$/, '');
  return s || '/';
};
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const PAGES = cfg.pages.map((p) => ({ ...p, url: ORIGIN + p.path, norm: normPath(p.path) }));
const PAGE_BY_NORM = new Map(PAGES.map((p) => [p.norm, p]));

const gscRegexFor = (pages) => `^https?://(www\\.)?${HOST_RE}(${pages.map((p) => escapeRe(p.norm)).join('|')})/?([?#].*)?$`;
const ga4RegexFor = (pages) => `^(${pages.map((p) => escapeRe(p.norm)).join('|')})/?([?#].*)?$`;
const pageForUrl = (u) => {
  try { return PAGE_BY_NORM.get(normPath(new URL(u, ORIGIN).pathname)); } catch { return undefined; }
};

// ---------- source status helpers ----------
const HINTS = {
  gsc: `In Search Console, add ${SA} as a user (Restricted is enough) on sc-domain:superhairpieces.com or on the https://www.superhairpieces.com/ property.`,
  ga4: `In GA4 Admin > Property access management, add ${SA} as a Viewer, and set the GA4_PROPERTY_ID env var on the Cloud Run service.`,
  merchant: `In Merchant Center > Settings > People and access, add ${SA} (Standard/Read access), set MERCHANT_ID, and register the Cloud project for the Merchant API.`,
};
const NAMES = { gsc: 'Google Search Console', ga4: 'Google Analytics 4', merchant: 'Merchant Center', merchantPerf: 'Merchant Center performance' };

function failure(api, e) {
  const status = e && e.status;
  const msg = (e && e.message) || String(e);
  const notConfigured = status === -1;
  const needsRegistration = /not registered|registerGcp|developer registration/i.test(msg);
  const pending = notConfigured || needsRegistration || [401, 403].includes(status) || /permission|insufficient|not authorized|forbidden|User does not have/i.test(msg);
  const base = api === 'merchantPerf' ? 'merchant' : api;
  return {
    ok: false, api, name: NAMES[api], pending, notConfigured, needsRegistration,
    status: status || null, message: msg.slice(0, 600), hint: HINTS[base],
  };
}
const ok = (api, extra = {}) => ({ ok: true, api, name: NAMES[api], fetchedAt: new Date().toISOString(), ...extra });
async function settle(api, fn) {
  try { return { data: await fn(), status: ok(api) }; } catch (e) {
    if (!(e instanceof g.ApiError) && !(e && e.status)) console.error(`[${api}]`, e);
    return { data: null, status: failure(api, e) };
  }
}

// ---------- Search Console ----------
const gscBody = (start, end, dimensions, regex, rowLimit = 25000) => ({
  startDate: start, endDate: end, dimensions, rowLimit, dataState: 'all',
  dimensionFilterGroups: [{ filters: [{ dimension: 'page', operator: 'includingRegex', expression: regex }] }],
});
function aggGsc(rows) {
  let clicks = 0, impressions = 0, posw = 0;
  for (const r of rows) { clicks += r.clicks || 0; impressions += r.impressions || 0; posw += (r.position || 0) * (r.impressions || 0); }
  return { clicks, impressions, ctr: impressions ? clicks / impressions : null, position: impressions ? posw / impressions : null };
}
const isQuickWin = (r) => r.position >= 4 && r.position <= 20;

async function gscOverview(range, fresh) {
  return cached(`gsc:ov:${range.id}`, fresh, async () => {
    const re = gscRegexFor(PAGES);
    const [cur, prev, pq] = await Promise.all([
      g.gscQuery(gscBody(range.start, range.end, ['page'], re)),
      g.gscQuery(gscBody(range.prevStart, range.prevEnd, ['page'], re)),
      g.gscQuery(gscBody(range.start, range.end, ['page', 'query'], re)),
    ]);
    const by = (rows) => {
      const m = {};
      for (const r of rows) { const p = pageForUrl(r.keys[0]); if (p) (m[p.key] = m[p.key] || []).push(r); }
      return m;
    };
    const c = by(cur.rows), pv = by(prev.rows), q = by(pq.rows);
    const pages = {};
    for (const p of PAGES) {
      const wins = (q[p.key] || []).filter(isQuickWin).sort((a, b) => b.impressions - a.impressions);
      pages[p.key] = {
        current: aggGsc(c[p.key] || []), previous: aggGsc(pv[p.key] || []),
        urls: (c[p.key] || []).map((r) => r.keys[0]),
        quickWins: wins.length, topQuickWins: wins.slice(0, 3).map((r) => ({ query: r.keys[1], position: r.position, impressions: r.impressions })),
      };
    }
    return { site: cur.site, pages, fetchedAt: new Date().toISOString() };
  });
}

async function gscPage(page, range, fresh) {
  return cached(`gsc:pg:${page.key}:${range.id}`, fresh, async () => {
    const re = gscRegexFor([page]);
    const [daily, queries, prevQueries] = await Promise.all([
      g.gscQuery(gscBody(range.start, range.end, ['date'], re)),
      g.gscQuery(gscBody(range.start, range.end, ['query'], re, 1000)),
      g.gscQuery(gscBody(range.prevStart, range.prevEnd, ['query'], re, 1000)),
    ]);
    const prevMap = new Map(prevQueries.rows.map((r) => [r.keys[0], r]));
    return {
      site: daily.site,
      daily: daily.rows.map((r) => ({ date: r.keys[0], clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position }))
        .sort((a, b) => a.date.localeCompare(b.date)),
      queries: queries.rows.map((r) => {
        const pr = prevMap.get(r.keys[0]);
        return { query: r.keys[0], clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position,
          prevPosition: pr ? pr.position : null, prevClicks: pr ? pr.clicks : null, quickWin: isQuickWin(r) };
      }).sort((a, b) => b.impressions - a.impressions),
      fetchedAt: new Date().toISOString(),
    };
  });
}

// ---------- GA4 ----------
const GA4_TOTAL_METRICS = ['sessions', 'engagedSessions', 'userEngagementDuration', 'keyEvents', 'totalRevenue', 'totalUsers'];
const ga4Filter = (regex) => ({ filter: { fieldName: 'landingPagePlusQueryString', stringFilter: { matchType: 'FULL_REGEXP', value: regex, caseSensitive: false } } });
// GA4 returns at most `limit` rows per report. landingPagePlusQueryString has one row per click id
// (?gclid=…, ?fbclid=…), so 90 days easily exceed 10,000 rows; a truncated report silently undercounts
// pages with lots of ad traffic. ga4All asks for big pages and follows rowCount with offset until complete.
const GA4_PAGE_SIZE = Number(process.env.GA4_PAGE_SIZE) || 100000;
const GA4_MAX_PAGES = 10;
async function ga4All(requests) {
  const reqs = requests.map((r) => ({ ...r, limit: GA4_PAGE_SIZE }));
  const reports = await g.ga4Batch(reqs);
  for (let i = 0; i < reports.length; i++) {
    const rep = reports[i];
    if (!rep) continue;
    rep.rows = rep.rows || [];
    for (let n = 1; n < GA4_MAX_PAGES && rep.rowCount > rep.rows.length; n++) {
      const [more] = await g.ga4Batch([{ ...reqs[i], offset: rep.rows.length }]);
      if (!more || !more.rows || !more.rows.length) break;
      rep.rows.push(...more.rows);
    }
    if (rep.rowCount > rep.rows.length) console.error(`[ga4] report still truncated: ${rep.rows.length} of ${rep.rowCount} rows`);
  }
  return reports;
}
function rowsOf(report) {
  const dh = (report.dimensionHeaders || []).map((h) => h.name);
  const mh = (report.metricHeaders || []).map((h) => h.name);
  return (report.rows || []).map((r) => {
    const d = {}, m = {};
    dh.forEach((n, i) => { d[n] = r.dimensionValues[i].value; });
    mh.forEach((n, i) => { m[n] = Number(r.metricValues[i].value) || 0; });
    return { d, m };
  });
}
const emptyGa = () => ({ sessions: 0, engagedSessions: 0, userEngagementDuration: 0, keyEvents: 0, totalRevenue: 0, totalUsers: 0 });
function addGa(t, m) { for (const k of Object.keys(t)) t[k] += m[k] || 0; return t; }
function finishGa(t) {
  const purchases = t.purchases == null ? null : t.purchases;
  return { ...t, purchases, engagementRate: t.sessions ? t.engagedSessions / t.sessions : null, avgEngagementTime: t.sessions ? t.userEngagementDuration / t.sessions : null,
    convRate: purchases != null && t.sessions ? purchases / t.sessions : null, revenuePerSession: t.sessions ? t.totalRevenue / t.sessions : null };
}
const isPrev = (d) => d.dateRange === 'previous' || d.dateRange === 'date_range_1';

async function ga4Overview(range, fresh) {
  return cached(`ga4:ov:${range.id}`, fresh, async () => {
    const f = ga4Filter(ga4RegexFor(PAGES));
    const both = [{ startDate: range.start, endDate: range.end, name: 'current' }, { startDate: range.prevStart, endDate: range.prevEnd, name: 'previous' }];
    // Purchases are a separate call: a GA4 batch fails as a whole, so if ecommercePurchases is ever rejected the
    // rest of the Overview still loads (purchases are then null and the UI says "not available").
    const purchasesP = ga4All([{ dimensions: [{ name: 'landingPagePlusQueryString' }], metrics: [{ name: 'ecommercePurchases' }],
      dateRanges: both, dimensionFilter: f, limit: 10000 }]).then((r) => ({ report: r[0] }), (e) => ({ error: e }));
    const reports = await ga4All([
      { dimensions: [{ name: 'landingPagePlusQueryString' }], metrics: GA4_TOTAL_METRICS.map((name) => ({ name })),
        dateRanges: [{ startDate: range.start, endDate: range.end, name: 'current' }, { startDate: range.prevStart, endDate: range.prevEnd, name: 'previous' }],
        dimensionFilter: f, limit: 10000 },
      { dimensions: [{ name: 'landingPagePlusQueryString' }, { name: 'sessionDefaultChannelGroup' }], metrics: [{ name: 'sessions' }, { name: 'keyEvents' }, { name: 'totalRevenue' }],
        dateRanges: [{ startDate: range.start, endDate: range.end }], dimensionFilter: f, limit: 10000 },
    ]);
    const pages = {};
    for (const p of PAGES) pages[p.key] = { current: emptyGa(), previous: emptyGa(), channels: {} };
    for (const { d, m } of rowsOf(reports[0])) {
      const p = PAGE_BY_NORM.get(normPath(d.landingPagePlusQueryString));
      if (p) addGa(isPrev(d) ? pages[p.key].previous : pages[p.key].current, m);
    }
    for (const { d, m } of rowsOf(reports[1] || {})) {
      const p = PAGE_BY_NORM.get(normPath(d.landingPagePlusQueryString));
      if (!p) continue;
      const ch = d.sessionDefaultChannelGroup || '(other)';
      pages[p.key].channels[ch] = (pages[p.key].channels[ch] || 0) + m.sessions;
    }
    const pur = await purchasesP;
    if (pur.report) {
      for (const k of Object.keys(pages)) { pages[k].current.purchases = 0; pages[k].previous.purchases = 0; }
      for (const { d, m } of rowsOf(pur.report)) {
        const p = PAGE_BY_NORM.get(normPath(d.landingPagePlusQueryString));
        if (p) (isPrev(d) ? pages[p.key].previous : pages[p.key].current).purchases += m.ecommercePurchases || 0;
      }
    } else console.error('[ga4] purchases by landing page unavailable:', (pur.error && pur.error.message) || pur.error);
    for (const k of Object.keys(pages)) { pages[k].current = finishGa(pages[k].current); pages[k].previous = finishGa(pages[k].previous); }
    return { currency: (reports[0].metadata && reports[0].metadata.currencyCode) || 'USD', pages, purchasesAvailable: !!pur.report, fetchedAt: new Date().toISOString() };
  });
}

async function ga4Page(page, range, fresh) {
  return cached(`ga4:pg:${page.key}:${range.id}`, fresh, async () => {
    const f = ga4Filter(ga4RegexFor([page]));
    const cur = { startDate: range.start, endDate: range.end, name: 'current' };
    const prev = { startDate: range.prevStart, endDate: range.prevEnd, name: 'previous' };
    const reports = await g.ga4Batch([
      { dimensions: [{ name: 'date' }], metrics: [{ name: 'sessions' }, { name: 'keyEvents' }, { name: 'totalRevenue' }], dateRanges: [cur], dimensionFilter: f, limit: 1000 },
      { dimensions: [{ name: 'sessionDefaultChannelGroup' }], metrics: ['sessions', 'engagedSessions', 'keyEvents', 'totalRevenue'].map((name) => ({ name })),
        dateRanges: [cur, prev], dimensionFilter: f, limit: 100 },
      { dimensions: [{ name: 'landingPagePlusQueryString' }], metrics: [{ name: 'sessions' }, { name: 'keyEvents' }], dateRanges: [cur],
        dimensionFilter: f, limit: 15, orderBys: [{ metric: { metricName: 'sessions' }, desc: true }] },
    ]);
    const daily = rowsOf(reports[0]).map(({ d, m }) => ({ date: `${d.date.slice(0, 4)}-${d.date.slice(4, 6)}-${d.date.slice(6, 8)}`, sessions: m.sessions, keyEvents: m.keyEvents, revenue: m.totalRevenue }))
      .sort((a, b) => a.date.localeCompare(b.date));
    const ch = {};
    for (const { d, m } of rowsOf(reports[1])) {
      const k = d.sessionDefaultChannelGroup;
      ch[k] = ch[k] || { channel: k, sessions: 0, engagedSessions: 0, keyEvents: 0, revenue: 0, prevSessions: 0 };
      if (isPrev(d)) ch[k].prevSessions += m.sessions;
      else { ch[k].sessions += m.sessions; ch[k].engagedSessions += m.engagedSessions; ch[k].keyEvents += m.keyEvents; ch[k].revenue += m.totalRevenue; }
    }
    const variants = rowsOf(reports[2]).map(({ d, m }) => ({ landingPage: d.landingPagePlusQueryString, sessions: m.sessions, keyEvents: m.keyEvents }));
    return { daily, channels: Object.values(ch).sort((a, b) => b.sessions - a.sessions), variants, fetchedAt: new Date().toISOString() };
  });
}

// ---------- Google Ads (via GA4's Google Ads link) ----------
// Cost / ad clicks / impressions only exist in GA4 when Google Ads is linked (GA4 Admin > Product links > Google Ads links).
// GA4 can't split advertiser cost by landing page, so this section is site-wide (all landing pages), per Ads campaign.
const NON_ADS = /^\((not set|organic|direct|referral|none|other|cpc|not provided)\)$|^$/i;
const PAID_GOOGLE_CHANNELS = ['Paid Search', 'Cross-network', 'Paid Shopping', 'Paid Video', 'Display'];
const paidGoogleFilter = () => ({ andGroup: { expressions: [
  { filter: { fieldName: 'sessionDefaultChannelGroup', inListFilter: { values: PAID_GOOGLE_CHANNELS } } },
  { filter: { fieldName: 'sessionSource', stringFilter: { matchType: 'FULL_REGEXP', value: '.*(google|youtube|doubleclick).*', caseSensitive: false } } },
] } });
const emptyAds = () => ({ cost: 0, adClicks: 0, adImpressions: 0, sessions: 0, engagedSessions: 0, purchases: 0, revenue: 0 });
function finishAds(t, costAvailable) {
  const c = costAvailable;
  return {
    ...t,
    cost: c ? t.cost : null, adClicks: c ? t.adClicks : null, adImpressions: c ? t.adImpressions : null,
    cpc: c && t.adClicks ? t.cost / t.adClicks : null,
    roas: c && t.cost ? t.revenue / t.cost : null,
    costPerPurchase: c && t.purchases ? t.cost / t.purchases : null,
    convRate: t.sessions ? t.purchases / t.sessions : null,
  };
}
const ADS_LIMIT_NOTE = 'Site-wide: Google Ads cost can’t be split by landing page in GA4, so these numbers cover every page the ads send people to.';

async function ga4Ads(range, fresh) {
  return cached(`ga4:ads:${range.id}`, fresh, async () => {
    const both = [{ startDate: range.start, endDate: range.end, name: 'current' }, { startDate: range.prevStart, endDate: range.prevEnd, name: 'previous' }];
    const cur = [both[0]];
    const C = [{ name: 'sessionGoogleAdsCampaignName' }];
    const traffic = ['sessions', 'engagedSessions', 'ecommercePurchases', 'totalRevenue'].map((name) => ({ name }));
    // cost is asked for on its own: if GA4 rejects advertiser metrics, traffic still shows
    const [costRes, trafficRes] = await Promise.all([
      g.ga4Batch([{ dimensions: C, metrics: ['advertiserAdCost', 'advertiserAdClicks', 'advertiserAdImpressions'].map((name) => ({ name })), dateRanges: both, limit: 1000 }])
        .then((r) => ({ r })).catch((e) => ({ e })),
      g.ga4Batch([
        { dimensions: C, metrics: traffic, dateRanges: both, limit: 1000 },
        { dimensions: [...C, { name: 'landingPage' }], metrics: [{ name: 'sessions' }], dateRanges: cur, limit: 5000, orderBys: [{ metric: { metricName: 'sessions' }, desc: true }] },
        { dimensions: [{ name: 'sessionCampaignName' }], metrics: traffic, dateRanges: both, dimensionFilter: paidGoogleFilter(), limit: 1000 },
        { dimensions: [{ name: 'sessionCampaignName' }, { name: 'landingPage' }], metrics: [{ name: 'sessions' }], dateRanges: cur, dimensionFilter: paidGoogleFilter(), limit: 5000, orderBys: [{ metric: { metricName: 'sessions' }, desc: true }] },
      ]),
    ]);
    if (costRes.e && !(costRes.e.status === 400)) throw costRes.e; // auth/permission problems: same as the rest of GA4
    const currency = (trafficRes[0].metadata && trafficRes[0].metadata.currencyCode) || 'USD';
    const build = (trafficRep, pagesRep, dim, costRows) => {
      const m = new Map();
      const get = (name) => { if (!m.has(name)) m.set(name, { campaign: name, current: emptyAds(), previous: emptyAds(), pages: [] }); return m.get(name); };
      for (const { d, m: v } of rowsOf(trafficRep)) {
        if (NON_ADS.test(d[dim] || '')) continue;
        const t = get(d[dim])[isPrev(d) ? 'previous' : 'current'];
        t.sessions += v.sessions; t.engagedSessions += v.engagedSessions; t.purchases += v.ecommercePurchases; t.revenue += v.totalRevenue;
      }
      for (const { d, m: v } of costRows) {
        if (NON_ADS.test(d[dim] || '')) continue;
        const t = get(d[dim])[isPrev(d) ? 'previous' : 'current'];
        t.cost += v.advertiserAdCost; t.adClicks += v.advertiserAdClicks; t.adImpressions += v.advertiserAdImpressions;
      }
      for (const { d, m: v } of rowsOf(pagesRep)) {
        if (NON_ADS.test(d[dim] || '') || !m.has(d[dim])) continue;
        const pg = PAGE_BY_NORM.get(normPath(d.landingPage));
        m.get(d[dim]).pages.push({ path: d.landingPage || '(not set)', sessions: v.sessions, tracked: pg ? pg.key : null, label: pg ? pg.label : null });
      }
      return [...m.values()];
    };
    const costRows = costRes.r ? rowsOf(costRes.r[0]) : [];
    const adsCampaigns = build(trafficRes[0], trafficRes[1], 'sessionGoogleAdsCampaignName', costRows);
    const anyCost = costRows.some(({ d, m: v }) => !NON_ADS.test(d.sessionGoogleAdsCampaignName || '') && (v.advertiserAdCost || v.advertiserAdClicks || v.advertiserAdImpressions));
    const linked = adsCampaigns.length > 0 || anyCost;
    let mode, campaigns, costAvailable;
    if (linked) { mode = 'ads'; campaigns = adsCampaigns; costAvailable = !!costRes.r; } else {
      campaigns = build(trafficRes[2], trafficRes[3], 'sessionCampaignName', []);
      mode = campaigns.length ? 'channels' : 'none'; costAvailable = false;
    }
    const totals = { current: emptyAds(), previous: emptyAds() };
    const rows = campaigns.map((c) => {
      for (const per of ['current', 'previous']) for (const k of Object.keys(totals[per])) totals[per][k] += c[per][k];
      const cu = finishAds(c.current, costAvailable), pv = finishAds(c.previous, costAvailable);
      const pages = c.pages.sort((a, b) => b.sessions - a.sessions);
      return {
        campaign: c.campaign, ...cu, prevSessions: pv.sessions, prevCost: pv.cost, prevRevenue: pv.revenue, prevRoas: pv.roas,
        trackedSessions: pages.filter((p) => p.tracked).reduce((n, p) => n + p.sessions, 0),
        topPages: pages.slice(0, 3),
      };
    }).filter((r) => r.sessions || r.cost || r.adClicks || r.prevSessions || r.prevCost)
      .sort((a, b) => (b.cost || 0) - (a.cost || 0) || b.sessions - a.sessions);
    const notes = [];
    if (mode === 'ads' && !costAvailable) notes.push('GA4 returned Google Ads campaigns but no cost data, so cost, ad clicks, CPC and ROAS are not shown.');
    if (mode === 'ads' && costAvailable && !totals.current.cost) notes.push('Google Ads is linked, but GA4 shows no ad spend in this period.');
    return {
      linked, mode, costAvailable, currency, scope: ADS_LIMIT_NOTE,
      totals: { current: finishAds(totals.current, costAvailable), previous: finishAds(totals.previous, costAvailable) },
      campaigns: rows, notes, costError: costRes.e ? String(costRes.e.message || costRes.e).slice(0, 300) : null,
      fetchedAt: new Date().toISOString(),
    };
  });
}

// ---------- Merchant Center ----------
const lc = (s) => String(s || '').toLowerCase();
const normLink = (u) => { try { const x = new URL(u, ORIGIN); return (x.host.replace(/^www\./, '') + normPath(x.pathname)); } catch { return lc(u); } };
const niceEnum = (s) => lc(s).replace(/_/g, ' ');

function fromMerchantApi(p) {
  const a = p.productAttributes || p.attributes || {};
  const st = p.productStatus || {};
  const dests = (st.destinationStatuses || []).map((d) => ({
    context: d.reportingContext, approved: d.approvedCountries || [], pending: d.pendingCountries || [], disapproved: d.disapprovedCountries || [],
  }));
  const issues = (st.itemLevelIssues || []).map((i) => ({
    code: i.code, severity: lc(i.severity).replace('not_impacted', 'not impacted') || 'not impacted',
    description: i.description || i.code, detail: i.detail || '', attribute: i.attribute || '', context: i.reportingContext || '', documentation: i.documentation || '',
  }));
  const price = a.price ? `${(Number(a.price.amountMicros) / 1e6).toFixed(2)} ${a.price.currencyCode || ''}`.trim() : '';
  return { offerId: p.offerId, title: a.title || p.offerId, link: a.link || '', availability: niceEnum(a.availability), price,
    customLabel0: a.customLabel0 || '', brand: a.brand || '', imageLink: a.imageLink || '', feedLabel: p.feedLabel || '', dests, issues };
}
function fromContentApi(r) {
  const parts = String(r.productId || '').split(':');
  const dests = (r.destinationStatuses || []).map((d) => ({ context: d.destination, approved: d.approvedCountries || [], pending: d.pendingCountries || [], disapproved: d.disapprovedCountries || [] }));
  const issues = (r.itemLevelIssues || []).map((i) => ({
    code: i.code, severity: { disapproved: 'disapproved', demoted: 'demoted' }[lc(i.servability)] || 'not impacted',
    description: i.description || i.code, detail: i.detail || '', attribute: i.attributeName || '', context: i.destination || '', documentation: i.documentation || '',
  }));
  return { offerId: parts.slice(3).join(':') || r.productId, title: r.title || r.productId, link: r.link || '', availability: '', price: '',
    customLabel0: '', brand: '', imageLink: '', feedLabel: parts[2] || '', dests, issues };
}
function classify(p) {
  const any = (k) => p.dests.some((d) => d[k].length);
  if (any('disapproved') && !any('approved')) return 'Disapproved';
  if (p.issues.some((i) => i.severity === 'disapproved' || i.severity === 'demoted') || any('disapproved')) return any('approved') ? 'Limited' : 'Disapproved';
  if (any('approved')) return 'Approved';
  if (any('pending')) return 'Pending';
  return 'Not eligible';
}

async function scrapedLinks(page, fresh) {
  try {
    return await cached(`site:${page.key}`, fresh, async () => {
      const html = await g.fetchSitePage(ORIGIN, page.path);
      const set = new Set();
      for (const m of html.matchAll(/href=["']((?:https?:\/\/(?:www\.)?[^"'\/]*superhairpieces\.com)?\/products\/[^"'#?]+)["']/gi)) set.add(normLink(m[1]));
      return [...set];
    }, 60 * 60 * 1000);
  } catch (e) {
    return [];
  }
}

async function merchantProductsNormalized(fresh) {
  return cached('mc:products', fresh, async () => {
    try {
      const raw = await g.merchantProducts();
      return { via: 'Merchant API v1 (products)', products: raw.map(fromMerchantApi) };
    } catch (e1) {
      if (e1.status === -1) throw e1;
      try {
        const raw = await g.contentProductStatuses();
        return { via: 'Content API v2.1 (productstatuses)', products: raw.map(fromContentApi), merchantApiError: e1.message };
      } catch (e2) {
        const err = new g.ApiError(e1.status || e2.status, `Merchant API: ${e1.message} | Content API: ${e2.message}`, 'merchant');
        throw err;
      }
    }
  });
}

async function merchantPerf(range, fresh) {
  return cached(`mc:perf:${range.id}`, fresh, async () => {
    const q = `SELECT offer_id, title, clicks, impressions, click_through_rate FROM product_performance_view WHERE date BETWEEN '${range.start}' AND '${range.end}'`;
    const rows = await g.merchantReport(q);
    const by = {};
    for (const r of rows) {
      const v = r.productPerformanceView || {};
      const k = lc(v.offerId);
      by[k] = by[k] || { clicks: 0, impressions: 0, title: v.title };
      by[k].clicks += Number(v.clicks) || 0;
      by[k].impressions += Number(v.impressions) || 0;
    }
    return by;
  });
}

async function getMerchant(range, fresh) {
  const prodRes = await settle('merchant', () => merchantProductsNormalized(fresh));
  const perfRes = prodRes.data ? await settle('merchantPerf', () => merchantPerf(range, fresh)) : { data: null, status: failure('merchantPerf', { message: 'Skipped until product access works', status: prodRes.status.status }) };
  const out = { sources: { merchant: prodRes.status, merchantPerf: perfRes.status } };
  if (!prodRes.data) return out;
  prodRes.status.via = prodRes.data.via;
  const products = prodRes.data.products;
  const links = {};
  await Promise.all(PAGES.map(async (p) => { links[p.key] = (p.merchant && p.merchant.scrapeLinks) ? await scrapedLinks(p, fresh) : []; }));
  const perf = perfRes.data || {};
  const focused = [];
  const seen = new Map();
  for (const prod of products) {
    const pk = [];
    const nl = normLink(prod.link);
    for (const p of PAGES) {
      const r = p.merchant || {};
      const hit = (r.customLabel0 || []).some((x) => lc(x) === lc(prod.customLabel0))
        || (r.offerIds || []).some((x) => lc(x) === lc(prod.offerId))
        || (r.linkContains || []).some((x) => lc(prod.link).includes(lc(x)))
        || (prod.link && links[p.key].includes(nl));
      if (hit) pk.push(p.key);
    }
    prod.status = classify(prod);
    const pf = perf[lc(prod.offerId)];
    prod.clicks = perfRes.data ? (pf ? pf.clicks : 0) : null;
    prod.impressions = perfRes.data ? (pf ? pf.impressions : 0) : null;
    prod.ctr = prod.impressions ? prod.clicks / prod.impressions : null;
    prod.pages = pk;
    if (pk.length) {
      const dupe = seen.get(lc(prod.offerId)); // same offer in several feeds: keep one row per offer+feed
      if (!dupe || dupe.feedLabel !== prod.feedLabel) { focused.push(prod); seen.set(lc(prod.offerId), prod); }
    }
  }
  const counts = (list) => {
    const c = { total: list.length, Approved: 0, Limited: 0, Pending: 0, Disapproved: 0, 'Not eligible': 0, outOfStock: 0 };
    for (const p of list) { c[p.status]++; if (p.availability === 'out of stock') c.outOfStock++; }
    return c;
  };
  const issueAgg = {};
  for (const p of focused) for (const i of p.issues) {
    const k = `${i.severity}|${i.description}`;
    issueAgg[k] = issueAgg[k] || { severity: i.severity, description: i.description, attribute: i.attribute, documentation: i.documentation, products: new Set(), pages: new Set() };
    issueAgg[k].products.add(p.offerId);
    p.pages.forEach((x) => issueAgg[k].pages.add(x));
  }
  const sevRank = { disapproved: 0, demoted: 1, 'not impacted': 2 };
  out.issues = Object.values(issueAgg).map((i) => ({ ...i, products: i.products.size, pages: [...i.pages] }))
    .sort((a, b) => (sevRank[a.severity] ?? 3) - (sevRank[b.severity] ?? 3) || b.products - a.products);
  out.countsAll = counts(products);
  out.countsFocused = counts(focused);
  out.pages = {};
  for (const p of PAGES) {
    const list = focused.filter((x) => x.pages.includes(p.key));
    const sum = (k) => (perfRes.data ? list.reduce((s, x) => s + (x[k] || 0), 0) : null);
    out.pages[p.key] = { ...counts(list), clicks: sum('clicks'), impressions: sum('impressions'), scrapedLinks: links[p.key].length };
  }
  out.products = focused.map(({ dests, ...rest }) => rest).sort((a, b) => (b.clicks || 0) - (a.clicks || 0));
  out.via = prodRes.data.via;
  return out;
}

// ---------- trend (Overview): all tracked pages together, per day ----------
async function gscTrend(range, fresh) {
  return cached(`gsc:trend:${range.id}`, fresh, async () => {
    const re = gscRegexFor(PAGES);
    const [cur, prev] = await Promise.all([
      g.gscQuery(gscBody(range.start, range.end, ['date'], re)),
      g.gscQuery(gscBody(range.prevStart, range.prevEnd, ['date'], re)),
    ]);
    const m = (rows) => rows.map((r) => ({ date: r.keys[0], value: r.clicks || 0 }));
    return { site: cur.site, current: m(cur.rows), previous: m(prev.rows), fetchedAt: new Date().toISOString() };
  });
}
async function ga4Trend(range, fresh) {
  return cached(`ga4:trend:${range.id}`, fresh, async () => {
    const [rep] = await g.ga4Batch([{ dimensions: [{ name: 'date' }], metrics: [{ name: 'sessions' }, { name: 'totalRevenue' }],
      dateRanges: [{ startDate: range.start, endDate: range.end, name: 'current' }, { startDate: range.prevStart, endDate: range.prevEnd, name: 'previous' }],
      dimensionFilter: ga4Filter(ga4RegexFor(PAGES)), limit: 10000 }]);
    const out = { sessions: { current: [], previous: [] }, revenue: { current: [], previous: [] } };
    for (const { d, m } of rowsOf(rep)) {
      const w = isPrev(d) ? 'previous' : 'current';
      out.sessions[w].push({ date: d.date, value: m.sessions });
      out.revenue[w].push({ date: d.date, value: m.totalRevenue });
    }
    return { ...out, currency: (rep.metadata && rep.metadata.currencyCode) || 'USD', fetchedAt: new Date().toISOString() };
  });
}
async function getTrend(range, fresh) {
  const [gsc, ga4] = await Promise.all([settle('gsc', () => gscTrend(range, fresh)), settle('ga4', () => ga4Trend(range, fresh))]);
  const trend = insights.shapeTrend(range, {
    clicks: gsc.data ? { current: gsc.data.current, previous: gsc.data.previous } : null,
    sessions: ga4.data ? ga4.data.sessions : null,
    revenue: ga4.data ? ga4.data.revenue : null,
  }, { trailingNull: ['clicks'] });
  return { range, sources: { gsc: gsc.status, ga4: ga4.status }, currency: ga4.data ? ga4.data.currency : 'USD', ...trend };
}

// ---------- public API ----------
const pageList = () => PAGES.map(({ key, label, path, url }) => ({ key, label, path, url }));

async function getOverview(range, fresh) {
  const [gsc, ga4] = await Promise.all([settle('gsc', () => gscOverview(range, fresh)), settle('ga4', () => ga4Overview(range, fresh))]);
  if (gsc.data) gsc.status.site = gsc.data.site;
  if (gsc.data) gsc.status.fetchedAt = gsc.data.fetchedAt;
  if (ga4.data) ga4.status.fetchedAt = ga4.data.fetchedAt;
  const gscRetentionStart = addDays(torontoToday(), -485);
  return {
    range, pages: pageList(), sources: { gsc: gsc.status, ga4: ga4.status },
    gsc: gsc.data, ga4: ga4.data,
    notes: [
      ...(range.prevStart < gscRetentionStart ? ['The previous period is partly older than Search Console keeps (about 16 months), so GSC comparisons may be understated.'] : []),
      ...(ga4.data && !ga4.data.purchasesAvailable ? ['GA4 didn’t return purchases by landing page this time, so purchases and conversion rate per page aren’t shown. Sessions and revenue are unaffected.'] : []),
    ],
  };
}

async function getAds(range, fresh) {
  const r = await settle('ga4', () => ga4Ads(range, fresh));
  if (r.data) r.status.fetchedAt = r.data.fetchedAt;
  return { range, sources: { ga4: r.status }, ads: r.data };
}

async function getPage(key, range, fresh) {
  const page = PAGES.find((p) => p.key === key);
  if (!page) return null;
  const [ov, gp, ga] = await Promise.all([
    getOverview(range, fresh),
    settle('gsc', () => gscPage(page, range, fresh)),
    settle('ga4', () => ga4Page(page, range, fresh)),
  ]);
  return {
    range, page: { key: page.key, label: page.label, path: page.path, url: page.url },
    sources: { gsc: gp.data ? ov.sources.gsc : gp.status, ga4: ga.data ? ov.sources.ga4 : ga.status },
    gscTotals: ov.gsc ? ov.gsc.pages[key] : null, ga4Totals: ov.ga4 ? ov.ga4.pages[key] : null, currency: ov.ga4 ? ov.ga4.currency : 'USD',
    gsc: gp.data, ga4: ga.data,
  };
}

const pct = (a, b) => (a == null || b == null || b === 0 ? null : (a - b) / b);
function scorecardRows(ov, mc) {
  return PAGES.map((p) => {
    const s = ov.gsc && ov.gsc.pages[p.key];
    const a = ov.ga4 && ov.ga4.pages[p.key];
    const m = mc && mc.pages && mc.pages[p.key];
    const ch = a ? a.channels : null;
    const chTotal = ch ? Object.values(ch).reduce((x, y) => x + y, 0) : 0;
    return {
      key: p.key, page: p.label, url: p.url,
      clicks: s ? s.current.clicks : null, clicksPrev: s ? s.previous.clicks : null, clicksChange: s ? pct(s.current.clicks, s.previous.clicks) : null,
      impressions: s ? s.current.impressions : null, impressionsChange: s ? pct(s.current.impressions, s.previous.impressions) : null,
      ctr: s ? s.current.ctr : null, position: s ? s.current.position : null,
      positionChange: s && s.current.position != null && s.previous.position != null ? s.current.position - s.previous.position : null,
      quickWins: s ? s.quickWins : null, topQuickWin: s && s.topQuickWins[0] ? s.topQuickWins[0].query : '',
      sessions: a ? a.current.sessions : null, sessionsPrev: a ? a.previous.sessions : null, sessionsChange: a ? pct(a.current.sessions, a.previous.sessions) : null,
      organicShare: ch && chTotal ? (ch['Organic Search'] || 0) / chTotal : null,
      engagementRate: a ? a.current.engagementRate : null,
      keyEvents: a ? a.current.keyEvents : null, keyEventsChange: a ? pct(a.current.keyEvents, a.previous.keyEvents) : null,
      revenue: a ? a.current.totalRevenue : null, revenuePrev: a ? a.previous.totalRevenue : null, revenueChange: a ? pct(a.current.totalRevenue, a.previous.totalRevenue) : null,
      purchases: a ? a.current.purchases : null, purchasesPrev: a ? a.previous.purchases : null, purchasesChange: a ? pct(a.current.purchases, a.previous.purchases) : null,
      convRate: a ? a.current.convRate : null, convRatePrev: a ? a.previous.convRate : null,
      revenuePerSession: a ? a.current.revenuePerSession : null, revenuePerSessionPrev: a ? a.previous.revenuePerSession : null,
      mcProducts: m ? m.total : null, mcIssues: m ? m.Disapproved + m.Limited : null,
      mcClicks: m ? m.clicks : null, mcImpressions: m ? m.impressions : null,
    };
  });
}

async function getScorecard(range, fresh) {
  const [ov, mc, ad] = await Promise.all([getOverview(range, fresh), getMerchant(range, fresh), getAds(range, fresh)]);
  return { range, sources: { ...ov.sources, ...mc.sources }, rows: scorecardRows(ov, mc), currency: ov.ga4 ? ov.ga4.currency : 'USD', ads: ad.ads };
}

async function registerMerchant(email) {
  return g.merchantRegisterGcp(email);
}

module.exports = { getOverview, getTrend, getAds, getPage, getMerchant, getScorecard, pageList, registerMerchant, _test: { scorecardRows, normPath, gscRegexFor, ga4RegexFor, pageForUrl, classify } };
