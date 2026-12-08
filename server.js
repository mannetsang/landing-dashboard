'use strict';
const path = require('path');
const express = require('express');
const compression = require('compression');
const auth = require('./src/auth');
const data = require('./src/data');
const { resolveRange } = require('./src/dates');
const exporter = require('./src/export');
const { MOCK_BASE } = require('./src/google');

const app = express();
app.set('trust proxy', true);
app.disable('x-powered-by');
app.use(compression());

app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'X-Frame-Options': 'DENY',
    'Strict-Transport-Security': 'max-age=31536000',
  });
  next();
});

const PUB = path.join(__dirname, 'public');
// Cache busting: BUILD is a hash of every front-end file. HTML pages are served with ?v=BUILD on each
// local CSS/JS link and Cache-Control: no-cache, so a new deploy can never run with a stale styles.css/app.js.
const fs = require('fs');
const crypto = require('crypto');
const BUILD = (() => {
  const h = crypto.createHash('sha1');
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
    .forEach((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : h.update(e.name).update(fs.readFileSync(path.join(d, e.name)))));
  walk(PUB);
  return h.digest('hex').slice(0, 10);
})();
const htmlCache = {};
function sendHtml(res, file, cacheControl = 'no-cache') {
  if (!htmlCache[file] || process.env.NODE_ENV !== 'production') {
    htmlCache[file] = fs.readFileSync(path.join(PUB, file), 'utf8')
      .replace(/(<(?:script|link)\b[^>]*?\b(?:src|href)=")(\/[^"?#]+\.(?:js|css|svg))(")/g, `$1$2?v=${BUILD}$3`);
  }
  res.set({ 'Cache-Control': cacheControl, 'Content-Type': 'text/html; charset=utf-8' }).send(htmlCache[file]);
}
// versioned asset URLs (?v=BUILD) can be cached for a long time; un-versioned ones must revalidate.
const staticOpts = (extra) => ({ ...extra, setHeaders: (res) => res.set('Cache-Control', res.req && res.req.query && res.req.query.v === BUILD ? 'no-cache' : 'no-cache') });
app.get('/healthz', (req, res) => res.json({ ok: true, build: BUILD }));
app.use('/assets', express.static(path.join(PUB, 'assets'), staticOpts()));

app.get('/login', (req, res) => {
  if (auth.isAuthed(req)) return res.redirect('/');
  sendHtml(res, 'login.html', 'no-store');
});
app.post('/login', express.urlencoded({ extended: false, limit: '2kb' }), (req, res) => {
  const ip = req.ip;
  if (!auth.configured()) return res.redirect(303, '/login?e=config');
  if (auth.throttled(ip)) return res.redirect(303, '/login?e=wait');
  if (!auth.checkPassword(req.body && req.body.password)) {
    auth.noteFail(ip);
    return res.redirect(303, '/login?e=1');
  }
  auth.setCookie(req, res, auth.issue(), auth.MAX_AGE_S);
  res.redirect(303, '/?fresh=1'); // first load after login bypasses the cache
});
app.post('/logout', (req, res) => {
  auth.setCookie(req, res, '', 0);
  res.redirect(303, '/login?out=1');
});

// Everything below requires a valid session.
app.use((req, res, next) => {
  if (auth.isAuthed(req)) return next();
  if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'login required' });
  return res.redirect('/login');
});

const fresh = (req) => req.query.refresh === '1';
const wrap = (fn) => async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    await fn(req, res);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Unexpected server error. Please try again.' });
  }
};

app.get('/api/meta', wrap(async (req, res) => {
  res.json({ pages: data.pageList(), mock: !!MOCK_BASE, ttlSeconds: require('./src/cache').TTL_MS / 1000 });
}));
app.get('/api/overview', wrap(async (req, res) => res.json(await data.getOverview(resolveRange(req.query), fresh(req)))));
app.get('/api/trend', wrap(async (req, res) => res.json(await data.getTrend(resolveRange(req.query), fresh(req)))));
app.get('/api/ads', wrap(async (req, res) => res.json(await data.getAds(resolveRange(req.query), fresh(req)))));
app.get('/api/page/:key', wrap(async (req, res) => {
  const out = await data.getPage(req.params.key, resolveRange(req.query), fresh(req));
  if (!out) return res.status(404).json({ error: 'Unknown page' });
  res.json(out);
}));
app.get('/api/merchant', wrap(async (req, res) => {
  const range = resolveRange(req.query);
  res.json({ range, ...(await data.getMerchant(range, fresh(req))) });
}));
app.get('/api/scorecard', wrap(async (req, res) => res.json(await data.getScorecard(resolveRange(req.query), fresh(req)))));
app.get('/api/export', wrap(async (req, res) => {
  const sc = await data.getScorecard(resolveRange(req.query), false);
  const name = `shp-landing-scorecard_${sc.range.start}_${sc.range.end}`;
  if (req.query.format === 'xlsx') {
    const buf = await exporter.xlsx(sc);
    res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="${name}.xlsx"` });
    return res.send(Buffer.from(buf));
  }
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}.csv"` });
  res.send(exporter.csv(sc));
}));
// One-time Merchant API developer registration for this Cloud project (explicit user action only).
app.post('/api/merchant/register', express.json({ limit: '2kb' }), wrap(async (req, res) => {
  const email = String((req.body && req.body.email) || '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid developer contact email.' });
  try {
    await data.registerMerchant(email);
    require('./src/cache').clear();
    res.json({ ok: true });
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
}));

app.get(['/', '/index.html'], (req, res) => sendHtml(res, 'index.html'));
app.use(express.static(PUB, staticOpts({ index: false })));
app.use((req, res) => res.status(404).send('Not found'));

const port = Number(process.env.PORT) || 8080;
app.listen(port, () => {
  console.log(`landing-dashboard listening on :${port}${MOCK_BASE ? ` (MOCK APIs at ${MOCK_BASE})` : ''}`);
  if (!auth.configured()) console.warn('APP_PASSWORD is not set: logins are disabled.');
});
