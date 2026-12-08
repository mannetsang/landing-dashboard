'use strict';
// Thin REST clients for Search Console, GA4 Data API and Merchant API.
// Auth = Application Default Credentials (Cloud Run runtime service account). No key files.
const { GoogleAuth } = require('google-auth-library');

const SCOPES = [
  'https://www.googleapis.com/auth/webmasters.readonly',
  'https://www.googleapis.com/auth/analytics.readonly',
  'https://www.googleapis.com/auth/content',
];
// For local tests only: route every Google host to a mock server, e.g. http://127.0.0.1:9999
const MOCK_BASE = process.env.MOCK_API_BASE || '';
const auth = MOCK_BASE ? null : new GoogleAuth({ scopes: SCOPES });

class ApiError extends Error {
  constructor(status, message, api) {
    super(message);
    this.status = status;
    this.api = api;
  }
}

async function accessToken() {
  if (MOCK_BASE) return 'mock-token';
  const client = await auth.getClient();
  const t = await client.getAccessToken();
  return typeof t === 'string' ? t : t.token;
}

function baseUrl(host) {
  return MOCK_BASE ? `${MOCK_BASE.replace(/\/$/, '')}/${host}` : `https://${host}`;
}

async function call(api, host, path, { method = 'GET', body } = {}) {
  let token;
  try {
    token = await accessToken();
  } catch (e) {
    throw new ApiError(401, `No Google credentials available (${e.message})`, api);
  }
  let res;
  try {
    res = await fetch(baseUrl(host) + path, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30000),
    });
  } catch (e) {
    throw new ApiError(0, `Network error calling ${host}: ${e.message}`, api);
  }
  const text = await res.text();
  let json = {};
  try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text }; }
  if (!res.ok) {
    const msg = (json.error && (json.error.message || json.error.status)) || `HTTP ${res.status}`;
    throw new ApiError(res.status, msg, api);
  }
  return json;
}

// ---------- Search Console ----------
const GSC_PRIMARY = process.env.GSC_SITE_URL || 'sc-domain:superhairpieces.com';
const GSC_FALLBACK = process.env.GSC_SITE_URL_FALLBACK || 'https://www.superhairpieces.com/';
let gscWorkingSite = null;

async function gscQuery(body) {
  const candidates = gscWorkingSite ? [gscWorkingSite] : [...new Set([GSC_PRIMARY, GSC_FALLBACK])];
  const errors = [];
  let lastStatus = 403;
  for (const site of candidates) {
    try {
      const json = await call('gsc', 'searchconsole.googleapis.com',
        `/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`, { method: 'POST', body });
      gscWorkingSite = site;
      return { site, rows: json.rows || [] };
    } catch (e) {
      errors.push(`${site}: ${e.message}`);
      if (gscWorkingSite) { gscWorkingSite = null; } // retry discovery next time
      if (![401, 403, 404].includes(e.status)) throw e;
      lastStatus = e.status;
    }
  }
  throw new ApiError(lastStatus, errors.join(' | '), 'gsc');
}

// ---------- GA4 Data API ----------
async function ga4Batch(requests) {
  const id = (process.env.GA4_PROPERTY_ID || '').trim();
  if (!id) throw new ApiError(-1, 'GA4_PROPERTY_ID is not set', 'ga4');
  const json = await call('ga4', 'analyticsdata.googleapis.com',
    `/v1beta/properties/${encodeURIComponent(id.replace(/^properties\//, ''))}:batchRunReports`,
    { method: 'POST', body: { requests } });
  return json.reports || [];
}

// ---------- Merchant API (with Content API v2.1 fallback for statuses) ----------
function merchantId() {
  const id = (process.env.MERCHANT_ID || '').trim();
  if (!id) throw new ApiError(-1, 'MERCHANT_ID is not set', 'merchant');
  return encodeURIComponent(id.replace(/^accounts\//, ''));
}

async function merchantProducts() {
  const id = merchantId();
  const out = [];
  let pageToken = '';
  for (let i = 0; i < 50; i++) {
    const q = `?pageSize=1000${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
    const json = await call('merchant', 'merchantapi.googleapis.com', `/products/v1/accounts/${id}/products${q}`);
    out.push(...(json.products || []));
    if (!json.nextPageToken) break;
    pageToken = json.nextPageToken;
  }
  return out;
}

// Legacy Content API v2.1 productstatuses (used only if the Merchant API call is refused).
async function contentProductStatuses() {
  const id = merchantId();
  const out = [];
  let pageToken = '';
  for (let i = 0; i < 50; i++) {
    const q = `?maxResults=250${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
    const json = await call('merchant', 'shoppingcontent.googleapis.com', `/content/v2.1/${id}/productstatuses${q}`);
    out.push(...(json.resources || []));
    if (!json.nextPageToken) break;
    pageToken = json.nextPageToken;
  }
  return out;
}

let reportsVersion = 'v1';
async function merchantReport(query) {
  const id = merchantId();
  const rows = [];
  let pageToken = '';
  for (let i = 0; i < 50; i++) {
    const body = { query, pageSize: 1000 };
    if (pageToken) body.pageToken = pageToken;
    let json;
    try {
      json = await call('merchant', 'merchantapi.googleapis.com', `/reports/${reportsVersion}/accounts/${id}/reports:search`, { method: 'POST', body });
    } catch (e) {
      if (e.status === 404 && reportsVersion === 'v1') { reportsVersion = 'v1beta'; i--; continue; }
      throw e;
    }
    rows.push(...(json.results || []));
    if (!json.nextPageToken) break;
    pageToken = json.nextPageToken;
  }
  return rows;
}

async function merchantRegisterGcp(developerEmail) {
  const id = merchantId();
  return call('merchant', 'merchantapi.googleapis.com',
    `/accounts/v1/accounts/${id}/developerRegistration:registerGcp`, { method: 'POST', body: { developerEmail } });
}

// ---------- Live landing page HTML (to find which products a page links to) ----------
async function fetchSitePage(origin, path) {
  const host = new URL(origin).host;
  const url = MOCK_BASE ? baseUrl(host) + path : origin + path;
  const res = await fetch(url, { headers: { 'User-Agent': 'SHP-Landing-Dashboard/1.0' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${path}`);
  return res.text();
}

module.exports = {
  ApiError, gscQuery, ga4Batch, merchantProducts, contentProductStatuses, merchantReport,
  merchantRegisterGcp, fetchSitePage, gscSite: () => gscWorkingSite || GSC_PRIMARY, MOCK_BASE,
};
