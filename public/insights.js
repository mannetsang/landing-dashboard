/* "What changed" summary, trend shaping, page revenue rows and good/bad colour classes.
 * Pure functions shared by the browser (window.SHP_INSIGHTS) and Node (src/data.js, test/smoke.js).
 * Everything is rule-based from the numbers passed in: no estimates, and a sentence is skipped when its data is missing. */
(function (root) {
  'use strict';
  const num = (v) => (v == null || v === '' || isNaN(Number(v)) ? null : Number(v));
  const pct = (cur, prev) => { cur = num(cur); prev = num(prev); return cur == null || prev == null || prev === 0 ? null : (cur - prev) / prev; };
  const FLAT = 0.005; // changes under 0.5% count as "no change"

  // Colour class for a change: 'up' = good (green), 'down' = bad (red), 'flat' = neutral/no change (grey).
  // invert: lower is better (avg position, CPC, cost per purchase). neutral: never good or bad (ad cost).
  // abs: compare the absolute difference instead of the relative one (avg position).
  function changeClass(cur, prev, { invert = false, neutral = false, abs = false } = {}) {
    cur = num(cur); prev = num(prev);
    if (cur == null || prev == null) return 'flat';
    const d = abs ? cur - prev : prev === 0 ? (cur === 0 ? 0 : Math.sign(cur)) : (cur - prev) / prev;
    if (neutral || Math.abs(d) < (abs ? 0.05 : FLAT)) return 'flat';
    return (invert ? d < 0 : d > 0) ? 'up' : 'down';
  }
  const WORD = { up: 'better', down: 'worse', flat: 'no change' };

  // ---------- formatting (en-US, like the rest of the dashboard) ----------
  const nf0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
  const fInt = (v) => nf0.format(Math.round(v));
  const fMoney = (v, cur = 'USD') => new Intl.NumberFormat('en-US', { style: 'currency', currency: cur || 'USD', maximumFractionDigits: Math.abs(v) >= 100 ? 0 : 2 }).format(v);
  const fPctAbs = (d) => { const a = Math.abs(d) * 100; return (a >= 10 ? a.toFixed(0) : a.toFixed(1)) + '%'; };
  const fRoas = (v) => v.toFixed(1) + '×';
  const fRate = (v) => (v * 100).toFixed(2) + '%';

  // a coloured inline piece: { t: '▲ 16%', cls: 'up'|'down'|'flat', sr: 'better than the previous period' }
  function mark(text, d, cls) {
    const arrow = d > 0 ? '▲' : d < 0 ? '▼' : '•';
    return { t: `${arrow} ${text}`, cls, sr: cls === 'flat' ? (d ? (d > 0 ? 'higher than the previous period' : 'lower than the previous period') : 'no change') : `${WORD[cls]} than the previous period` };
  }
  const pctMark = (cur, prev, o) => { const d = pct(cur, prev); return d == null ? null : mark(fPctAbs(d), d, changeClass(cur, prev, o)); };
  const diffMark = (d, text, o = {}) => mark(text, d, o.neutral || !d ? 'flat' : (o.invert ? d < 0 : d > 0) ? 'up' : 'down');

  // "Sessions are up ▲ 16% to 10,336" / "Google clicks fell ▼ 10% to 177"
  function clause(name, cur, prev, fmt, { plural = true, o } = {}) {
    cur = num(cur); prev = num(prev);
    if (cur == null) return null;
    const d = pct(cur, prev);
    if (d == null) return { dir: 0, parts: [`${name} ${plural ? 'were' : 'was'} ${fmt(cur)} (no previous-period data to compare)`] };
    if (Math.abs(d) < FLAT) return { dir: 0, parts: [`${name} ${plural ? 'are' : 'is'} flat at ${fmt(cur)} (`, mark('0%', 0, 'flat'), ')'] };
    return { dir: d, cls: changeClass(cur, prev, o), parts: [`${name} ${d > 0 ? (plural ? 'are up' : 'is up') : (plural ? 'are down' : 'is down')} `, pctMark(cur, prev, o), ` to ${fmt(cur)}`] };
  }
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  // Totals over the tracked pages (same numbers as the Overview cards).
  function totals(ov) {
    const out = { gsc: null, ga4: null };
    if (ov && ov.gsc && ov.gsc.pages) {
      const t = { current: { clicks: 0, impressions: 0 }, previous: { clicks: 0, impressions: 0 } };
      for (const p of Object.values(ov.gsc.pages)) for (const w of ['current', 'previous']) { t[w].clicks += num(p[w].clicks) || 0; t[w].impressions += num(p[w].impressions) || 0; }
      out.gsc = t;
    }
    if (ov && ov.ga4 && ov.ga4.pages) {
      const z = () => ({ sessions: 0, revenue: 0, purchases: 0 });
      const t = { current: z(), previous: z(), purchasesAvailable: true };
      for (const p of Object.values(ov.ga4.pages)) for (const w of ['current', 'previous']) {
        t[w].sessions += num(p[w].sessions) || 0; t[w].revenue += num(p[w].totalRevenue) || 0;
        if (num(p[w].purchases) == null) t.purchasesAvailable = false; else t[w].purchases += num(p[w].purchases);
      }
      out.ga4 = t;
    }
    return out;
  }

  // Biggest gainer and loser by absolute change of a per-page metric.
  function movers(pages, get) {
    const list = pages.map((p) => { const c = num(get(p, 'current')), v = num(get(p, 'previous')); return c == null || v == null ? null : { page: p, cur: c, prev: v, diff: c - v }; }).filter(Boolean);
    const sorted = list.slice().sort((a, b) => a.diff - b.diff);
    const loser = sorted.length && sorted[0].diff < 0 ? sorted[0] : null;
    const gainer = sorted.length && sorted[sorted.length - 1].diff > 0 ? sorted[sorted.length - 1] : null;
    return { gainer, loser };
  }

  // ov = /api/overview, ads = /api/ads (optional). Returns { sentences: [[part, ...], ...], text }.
  // A part is a plain string or a coloured change { t, cls, sr }.
  function buildSummary(ov, ads, opts = {}) {
    const currency = opts.currency || (ov && ov.ga4 && ov.ga4.currency) || 'USD';
    const money = (v) => fMoney(v, currency);
    const pages = (ov && ov.pages) || [];
    const T = totals(ov);
    const S = [];
    // 1. traffic: GA4 sessions + Search Console clicks on the tracked pages
    const a = T.ga4 ? clause('sessions', T.ga4.current.sessions, T.ga4.previous.sessions, fInt) : null;
    const b = T.gsc ? clause('Google clicks', T.gsc.current.clicks, T.gsc.previous.clicks, fInt) : null;
    if (a || b) {
      const first = a || b, second = a && b ? b : null;
      const s = [cap(first.parts[0]), ...first.parts.slice(1)];
      if (second) {
        const same = (first.cls || 'flat') === (second.cls || 'flat');
        s.push(same ? ', and ' : ', but ', ...second.parts);
      }
      s.push('.');
      S.push(s);
    }
    // 2. biggest page movers by Search Console clicks
    if (T.gsc && pages.length) {
      const m = movers(pages, (p, w) => ov.gsc.pages[p.key] && ov.gsc.pages[p.key][w].clicks);
      const unit = (n) => `${fInt(Math.abs(n))} click${Math.abs(n) === 1 ? '' : 's'}`;
      if (m.loser && m.gainer) S.push([`The biggest drop in Google clicks was ${m.loser.page.label} (`, diffMark(m.loser.diff, unit(m.loser.diff)), `), while ${m.gainer.page.label} gained the most (`, diffMark(m.gainer.diff, unit(m.gainer.diff)), ').']);
      else if (m.loser) S.push([`The biggest drop in Google clicks was ${m.loser.page.label} (`, diffMark(m.loser.diff, unit(m.loser.diff)), ').']);
      else if (m.gainer) S.push([`The biggest gain in Google clicks was ${m.gainer.page.label} (`, diffMark(m.gainer.diff, unit(m.gainer.diff)), ').']);
    }
    // 3. revenue (+ purchases and conversion rate when GA4 returned purchases)
    if (T.ga4) {
      const c = T.ga4.current, p = T.ga4.previous;
      const r = clause('revenue', c.revenue, p.revenue, money, { plural: false });
      if (r && (c.revenue || p.revenue)) {
        const s = [cap(r.parts[0]), ...r.parts.slice(1)];
        if (T.ga4.purchasesAvailable) {
          s.push(` from ${fInt(c.purchases)} purchase${c.purchases === 1 ? '' : 's'}`);
          const cr = c.sessions ? c.purchases / c.sessions : null, pr = p.sessions ? p.purchases / p.sessions : null;
          if (cr != null && pr != null) {
            const dpp = (cr - pr) * 100;
            if (Math.abs(dpp) < 0.005) s.push(`; conversion rate held at ${fRate(cr)}`);
            else s.push(`; conversion rate ${dpp > 0 ? 'rose to' : 'fell to'} ${fRate(cr)} (`, diffMark(dpp, `${Math.abs(dpp).toFixed(2)} pts`), ')');
          }
        }
        s.push('.');
        S.push(s);
      }
    }
    // 4. biggest page movers by revenue (or by sessions when there's no revenue at all)
    if (T.ga4 && pages.length) {
      const useRev = T.ga4.current.revenue || T.ga4.previous.revenue;
      const key = useRev ? 'totalRevenue' : 'sessions';
      const m = movers(pages, (p, w) => ov.ga4.pages[p.key] && ov.ga4.pages[p.key][w][key]);
      const amt = (d) => (useRev ? money(Math.abs(d)) : `${fInt(Math.abs(d))} sessions`);
      const what = useRev ? 'revenue' : 'sessions';
      const parts = [];
      if (m.gainer) parts.push(`${m.gainer.page.label} added the most ${what} (`, diffMark(m.gainer.diff, amt(m.gainer.diff)), ')');
      if (m.loser) parts.push(m.gainer ? `, and ${m.loser.page.label} lost the most (` : `${m.loser.page.label} lost the most ${what} (`, diffMark(m.loser.diff, amt(m.loser.diff)), ')');
      if (parts.length) S.push([...parts, '.']);
    }
    // 5. Google Ads (site-wide, from GA4's Google Ads link)
    const A = ads && ads.ads ? ads.ads : ads && ads.totals ? ads : null;
    if (A && A.mode !== 'none' && A.totals) {
      const c = A.totals.current, p = A.totals.previous;
      if (A.mode === 'ads' && A.costAvailable && num(c.roas) != null && num(p.roas) != null) {
        const d = c.roas - p.roas;
        const s = [`Google Ads ROAS ${Math.abs(d) < 0.05 ? 'held at' : d > 0 ? 'rose from' : 'fell from'} ${Math.abs(d) < 0.05 ? fRoas(c.roas) : `${fRoas(p.roas)} to ${fRoas(c.roas)}`} (`, pctMark(c.roas, p.roas) || mark('0%', 0, 'flat'), ')'];
        if (num(c.cost) != null) {
          s.push(` on ${money(c.cost)} of ad spend`);
          const cm = pctMark(c.cost, p.cost, { neutral: true }); if (cm) s.push(' (', cm, ')');
        }
        if (num(c.costPerPurchase) != null && num(p.costPerPurchase) != null) {
          const d2 = pct(c.costPerPurchase, p.costPerPurchase);
          if (d2 != null) s.push(`; cost per purchase ${Math.abs(d2) < FLAT ? 'held at' : d2 > 0 ? 'rose' : 'fell'} `, ...(Math.abs(d2) < FLAT ? [] : [pctMark(c.costPerPurchase, p.costPerPurchase, { invert: true }), ' to ']), money(c.costPerPurchase));
        }
        s.push(' (site-wide).');
        S.push(s);
      } else if (num(c.revenue) != null && (c.revenue || p.revenue)) {
        const r = clause(A.mode === 'ads' ? 'Google Ads revenue' : 'paid Google revenue', c.revenue, p.revenue, money, { plural: false });
        if (r) S.push([cap(r.parts[0]), ...r.parts.slice(1), ' (site-wide; no ad cost available, so no ROAS).']);
      }
    }
    const text = S.map((s) => s.map((x) => (typeof x === 'string' ? x : x.t)).join('')).join(' ');
    return { sentences: S, text };
  }

  // ---------- trend ----------
  const DAY = 86400000;
  const addDays = (s, n) => new Date(Date.parse(s + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
  const normDate = (d) => (/^\d{8}$/.test(d) ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : String(d).slice(0, 10));
  // rows: [{date, value}] -> one value per day from start for n days. Days with no row are 0, except days after the
  // last date the source returned when trailingNull is set (Search Console is ~2 days behind: "not in yet", not zero).
  function daily(rows, start, n, trailingNull) {
    if (!rows) return null;
    const m = new Map(); let last = '';
    for (const r of rows) { const d = normDate(r.date); m.set(d, (m.get(d) || 0) + (num(r.value) || 0)); if (d > last) last = d; }
    const out = [];
    for (let i = 0; i < n; i++) { const d = addDays(start, i); out.push(m.has(d) ? Math.round(m.get(d) * 100) / 100 : trailingNull && (!last || d > last) ? null : 0); }
    return out;
  }
  function bucket(arr, size) {
    if (!arr || size === 1) return arr;
    const out = [];
    for (let i = 0; i < arr.length; i += size) { const s = arr.slice(i, i + size).filter((v) => v != null); out.push(s.length ? Math.round(s.reduce((a, b) => a + b, 0) * 100) / 100 : null); }
    return out;
  }
  // range = {start, end, prevStart, prevEnd, days}; series = { clicks: {current, previous}, sessions: {...}, revenue: {...} }
  // with each side a list of {date, value} (or null when the source is unavailable).
  // Daily points, or weekly sums (7-day blocks from the first day) when the range is over 60 days.
  // The previous period is aligned point by point (day 1 with day 1).
  function shapeTrend(range, series, opts = {}) {
    const n = range.days, week = n > 60, size = week ? 7 : 1;
    const labels = [], prevLabels = [], ends = [];
    for (let i = 0; i < n; i += size) { labels.push(addDays(range.start, i)); prevLabels.push(addDays(range.prevStart, i)); ends.push(addDays(range.start, Math.min(i + size, n) - 1)); }
    const out = { granularity: week ? 'week' : 'day', labels, prevLabels, ends, partialLast: week && n % 7 !== 0, metrics: {} };
    for (const [k, s] of Object.entries(series)) {
      const tn = (opts.trailingNull || []).includes(k);
      out.metrics[k] = s ? { current: bucket(daily(s.current, range.start, n, tn), size), previous: bucket(daily(s.previous, range.prevStart, n, false), size) } : null;
    }
    return out;
  }

  // ---------- revenue & conversion per landing page ----------
  // ga4Pages = /api/overview ga4.pages. Purchases are null when GA4 didn't return ecommercePurchases.
  function pageRevenueRows(pages, ga4Pages) {
    return pages.map((p) => {
      const g = ga4Pages && ga4Pages[p.key];
      const c = g ? g.current : null, v = g ? g.previous : null;
      const pick = (o, k) => (o ? num(o[k]) : null);
      const sessions = pick(c, 'sessions'), sessionsPrev = pick(v, 'sessions');
      const revenue = pick(c, 'totalRevenue'), revenuePrev = pick(v, 'totalRevenue');
      const purchases = pick(c, 'purchases'), purchasesPrev = pick(v, 'purchases');
      const rate = (a, s) => (a == null || !s ? null : a / s);
      return {
        key: p.key, page: p.label, sessions, sessionsPrev, purchases, purchasesPrev, revenue, revenuePrev,
        convRate: rate(purchases, sessions), convRatePrev: rate(purchasesPrev, sessionsPrev),
        revenuePerSession: rate(revenue, sessions), revenuePerSessionPrev: rate(revenuePrev, sessionsPrev),
        revenueChange: pct(revenue, revenuePrev), purchasesChange: pct(purchases, purchasesPrev),
      };
    });
  }

  const api = { changeClass, pct, buildSummary, totals, movers, shapeTrend, daily, bucket, pageRevenueRows };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.SHP_INSIGHTS = api;
})(typeof window !== 'undefined' ? window : this);
