# Superhairpieces landing page dashboard

A small password-protected web app that shows **live** Google Search Console, Google Analytics 4 and Google Merchant Center data for the Superhairpieces landing pages. It runs on Cloud Run as `landing-dashboard@shp-outreach-desk.iam.gserviceaccount.com` and reads Google data with Application Default Credentials. It uses no key files.

## What you get
- **Overview** shows KPI cards with the change vs the previous period: clicks, impressions, CTR, average position, sessions and revenue. It also has a channel-mix donut, a channels-per-page stacked bar, a clicks-vs-impressions chart and one card per page.
- **What changed** (top of Overview): 3–5 plain sentences built by fixed rules in `public/insights.js` (no AI): sessions and Google clicks, the biggest click loser/gainer page, revenue with purchases and conversion rate, the pages that added/lost the most revenue, and Google Ads ROAS / ad spend / cost per purchase (site-wide). A sentence is skipped when its data is missing; nothing is estimated.
- **Trend** (Overview): Clicks / Sessions / Revenue toggle for all tracked landing pages together, daily up to 60 days and weekly beyond, with the previous period as a faint dashed line (`/api/trend`). Search Console days that aren't in yet (≈2-day lag) are left empty, not zero.
- **Revenue & conversion per landing page** (Overview): sortable table with sessions, GA4 purchases (`ecommercePurchases`), revenue, conversion rate (purchases / sessions), revenue per session and % revenue change. The same numbers appear as cards on Per page, as Scorecard columns and in the CSV/Excel exports. If GA4 ever rejects purchases by landing page, those cells show “—” with a note and everything else still loads.
- **Colours**: changes are green when better, red when worse and grey when neutral (ad spend). Lower-is-better numbers (position, CPC, cost per purchase) are inverted. ▲/▼ arrows and +/− signs are always shown, so colour is never the only cue; Excel change cells use the same green/red.
- **GA4 row paging**: landing-page reports follow GA4's `rowCount` with `offset` (up to 100,000 rows a page), because URLs with `?gclid=`/`?fbclid=` create one row per ad click and a single 10,000-row page undercounted pages with heavy ad traffic over 90 days.
- **Per page** shows the daily search trend and sessions, a channels donut and table, and top queries. Quick-win queries (positions 4–20) are highlighted and can be filtered. The page's Merchant Center products are listed too.
- **Merchant Center** shows status counts (Approved / Limited / Disapproved / Pending) for products on these pages and feed-wide, plus issues and clicks/impressions per product (`product_performance_view`).
- **Scorecard** is a sortable table with one row per page, with CSV and Excel export.
- **Date range**: last 28 days, last 90 days (default), last 12 months or a custom range. The comparison period is the same length, immediately before.
- Data is fetched live on every load (no cache; set CACHE_TTL_SECONDS>0 to enable one). "Last updated" is shown in Toronto time.
- **Tooltips**: every tab, KPI card, chart title and table column explains what the number is, where it comes from and how it compares with the other tabs. Hover the name itself (dotted underline; ≈150 ms delay, no flicker), focus it with the keyboard, or tap it on mobile; the bubble appears right next to the name. Tapping a tab still switches tab and clicking a column header still sorts. All texts live in `public/tips.js`; the Excel export reuses them as header-cell notes.
- **Cache busting**: HTML is served with `?v=<build hash>` on every CSS/JS link and `Cache-Control: no-cache`; versioned assets are cached long-term, so a new deploy never runs with a stale `styles.css`/`app.js` (`/healthz` reports the build hash).
- **Visits by channel pies**: Overview shows GA4 sessions by default channel group summed over all landing pages; each Per-page view shows the same for that page. Legend and tooltip show % and session counts; slices under 2% are grouped as “Other” (tooltip lists the exact channels). These are GA4 sessions, not Search Console clicks. Channel colours are fixed in `public/channels.js` and shared by every channel chart.
- `npm test` runs API checks plus headless-Chrome checks (label hover tooltips, sorting, pies) when Chrome is found (`CHROME_PATH` to override).
- If a source isn't authorized yet, an **"Access pending for X"** card explains how to fix it. Numbers are never estimated or faked.

## Configuration (environment variables)
| Variable | Default | Notes |
|---|---|---|
| `APP_PASSWORD` | – (required) | Sign-in password, from Secret Manager (`landing-dashboard-app-password`) |
| `GA4_PROPERTY_ID` | `294602181` (deploy.cmd) | Numeric GA4 property ID |
| `MERCHANT_ID` | `289630622` (deploy.cmd) | Merchant Center account ID |
| `GSC_SITE_URL` | `sc-domain:superhairpieces.com` | Tries `GSC_SITE_URL_FALLBACK` (`https://www.superhairpieces.com/`) if refused |
| `CACHE_TTL_SECONDS` | `300` | In-memory cache |
| `SESSION_HOURS` | `12` | Sign-in cookie lifetime |
| `SESSION_SECRET` | derived from APP_PASSWORD | Optional; changing the password signs everyone out |

## Access the service account needs (one-time, by the account owner)
1. **Search Console**: Settings > Users and permissions > add `landing-dashboard@shp-outreach-desk.iam.gserviceaccount.com` (Restricted is enough) on the `sc-domain:superhairpieces.com` property.
2. **GA4**: Admin > Property access management > add the same email as **Viewer** on property 294602181.
3. **Merchant Center**: Settings > People and access > add the same email (Standard / read access) on account 289630622.
4. **Merchant API registration**: the Merchant API only answers after the Cloud project is registered with the Merchant Center account. Once the service account has access, open the Merchant Center tab. If it says registration is needed, enter a developer contact email and click **Register project**. This calls `accounts.developerRegistration.registerGcp` once.

## Deploy (Windows, no PowerShell scripts)
```
cd landing-dashboard
deploy.cmd check     (prints the settings, changes nothing)
deploy.cmd
```
`deploy.cmd` takes these steps:
1. Creates the `landing-dashboard-app-password` secret if it's missing. It generates a random password and saves it to `%USERPROFILE%\landing-dashboard-APP_PASSWORD.txt`, outside the project folder. The password is never printed.
2. Grants the service account `roles/secretmanager.secretAccessor` on that secret.
3. Runs `gcloud run deploy landing-dashboard --source . --region us-central1 --allow-unauthenticated …`.

Override a default with `set NAME=value` before running it.

## Add or change landing pages
Edit `config/pages.json`. Each page needs a unique `key`, a `label` and a `path`. `merchant` holds the rules that map Merchant Center products to the page:
- `customLabel0`: products whose custom label 0 matches.
- `offerIds`: explicit offer IDs.
- `linkContains`: product link contains this text.
- `scrapeLinks: true`: products whose link appears on the live page (re-read every hour).

Redeploy afterwards.

## Local testing with mocked Google APIs
```
npm install
npm run mock      # http://localhost:8080, password "localtest", fake data + "Local test mode" banner
npm test          # end-to-end checks incl. access-pending scenarios
npm run screens   # PNG screenshots into ./screens (needs Google Chrome)
node test/screens-features.js   # screens/whats-changed.png, trend.png, page-revenue.png (mock data, marked MOCK)
```
`MOCK_DENY=gsc,ga4,merchant,merchant-unregistered,merchant-perf,ga4-purchases` simulates missing access. `MOCK_GSC_DOMAIN_DENY=1` simulates a refused domain property. `GA4_PAGE_SIZE=20` forces GA4 paging in tests. Mock mode is only active when `MOCK_API_BASE` is set; Cloud Run never sets it.
