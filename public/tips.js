/* Tooltip texts for the landing page dashboard – edit the wording here (plain text only, no HTML).
 * Keys are "section.name", e.g. TIPS.scorecard.clicks. Used by public/app.js (tooltips on the labels themselves)
 * and by src/export.js (notes on the Excel header cells).
 * Sources: GSC = Google Search Console, GA4 = Google Analytics 4, MC = Google Merchant Center.
 * "Previous period" = the same number of days right before the selected date range. */
(function (root) {
  'use strict';
  const T = {};

  // ---------- top navigation tabs ----------
  T.tabs = {
    overview: 'The big picture for all landing pages together: Google search (Search Console) and visits and revenue (GA4), each with the change vs the previous period, plus channel charts and one card per page. Start here, then open Per page or Scorecard for details.',
    page: 'Everything about one landing page: its Google search numbers, GA4 visits and channels, the search queries it shows up for (with quick wins), and its Merchant Center products. Clicks, impressions, sessions and revenue of all pages add up to the Overview totals.',
    merchant: 'Google Merchant Center: the products linked from these landing pages, their approval status and issues, and their clicks and impressions in Google Shopping / free product listings. Those product clicks are separate from the web search clicks on the other tabs.',
    scorecard: 'One row per landing page with Search Console, GA4 and Merchant Center numbers side by side, so you can compare pages with each other. Click a column header to sort, or export to CSV or Excel.',
  };

  // ---------- KPI cards (Overview + Per page; Overview shows the total of all landing pages) ----------
  T.kpi = {
    clicks: 'Clicks from Google’s regular (organic) search results to the page. Source: Search Console. Roughly comparable to GA4 “Organic Search” sessions, but they won’t match exactly (different counting, cookie consent and ad blockers, and Search Console only counts Google).',
    impressions: 'How many times the page appeared in Google search results, clicked or not. Source: Search Console. This measures visibility; Sessions (GA4) measures actual visits from all channels.',
    ctr: 'Click-through rate = Clicks ÷ Impressions: the share of people who saw the page in Google results and clicked it. Source: Search Console. Higher is better.',
    position: 'Average ranking in Google search results (1 = the top result), weighted by impressions. Lower is better, so a drop in this number is an improvement (shown in green). Source: Search Console.',
    sessions: 'GA4 visits that started on this page (it was the landing page), from every channel: Google search, ads, direct, email, social and more. Only the Organic Search part is comparable to Search Console clicks.',
    engagementRate: 'Share of the GA4 sessions starting on this page that were “engaged” (lasted over 10 seconds, viewed 2+ pages, or converted). Source: GA4. Higher means visitors find the page useful.',
    avgEngagementTime: 'Average time visitors actively spent (page in focus) per session that started on this page. Source: GA4 (engagement time ÷ sessions).',
    revenue: 'GA4 revenue from sessions that started on this page, even if the purchase happened later in the same visit. Source: GA4. Compare it with Sessions to see which pages bring buyers, not just visitors.',
    purchases: 'GA4 ecommerce purchases in sessions that started on this page (GA4 metric: ecommercePurchases). Counted by landing page, so the purchase may happen later in the same visit. Different from Ads purchases, which are site-wide and only from Google Ads.',
    convRate: 'Conversion rate = Purchases ÷ Sessions for visits that started on this page (GA4). The change is in percentage points. Different from the Ads conv. rate, which covers only Google Ads visits on the whole site.',
    revenuePerSession: 'Revenue per session = GA4 revenue ÷ GA4 sessions for visits that started on this page: what one visit is worth on average. Lets you compare pages with very different traffic.',
    // Merchant Center tab (status = current status, not tied to the date range)
    mcTotal: 'Merchant Center products matched to at least one landing page (by custom label 0, offer ID, link text, or product links found on the live page; see config/pages.json). “in the feed” = every product in the Merchant Center account.',
    mcApproved: 'Products approved to show on Google with no limiting issues. This is the current status, not tied to the date range. “feed-wide” = all products in the account.',
    mcLimited: 'Products approved in some places but with issues that demote them or block them in some destinations or countries. They can still get clicks, just fewer, so they are worth fixing.',
    mcDisapproved: 'Products not approved anywhere, so they can’t show in Google Shopping or free listings until fixed. See “Issues on these products” below.',
    mcPending: 'Products Google is still reviewing; no final status yet.',
    mcOutOfStock: 'Products whose Merchant Center availability is “out of stock”.',
  };

  // ---------- chart and section titles ----------
  T.charts = {
    visitsByChannel: 'Where the visits to all landing pages came from: GA4 sessions (visits that started on one of these pages) split by channel, for the selected dates. These are GA4 visits, not Search Console clicks; the Organic Search slice is the GA4 counterpart of GSC clicks, but the numbers won’t match exactly. Slices under 2% are grouped as “Other” (hover for exact values).',
    channelsPerPage: 'The same GA4 channel split, one bar per landing page; colours match the pies. The number after each bar is that page’s Google clicks from Search Console. Clicks only come from Google search, so compare them with the Organic Search part of the bar. They won’t match exactly: GA4 also counts other search engines and counts visits, not clicks. Hover a bar for the full page name and totals.',
    clicksVsImpressions: 'Search Console clicks (left axis) and impressions (right axis) for each landing page. Many impressions with few clicks means a low CTR: a good candidate for a better page title or description.',
    pages: 'One card per landing page with its Search Console clicks and average position, its GA4 sessions, and how many quick-win queries it has. Click a page to open it in the Per page tab.',
    searchTrend: 'Daily Search Console clicks (left axis) and impressions (right axis) for this page: the Clicks and Impressions cards above, day by day.',
    sessionsByDay: 'Daily GA4 sessions that started on this page, from all channels. If search clicks fall but sessions don’t, other channels are making up the difference.',
    gscCompare: 'Search Console clicks only come from Google search results, so they are compared with the Organic Search slice (GA4 visits from all search engines). The two won’t match exactly: GA4 also counts Bing etc., needs cookie consent, and counts visits rather than clicks. Same dates for both.',
    pageVisitsByChannel: 'Where this page’s visits came from: GA4 sessions that started on this page, split by channel. Not Search Console clicks; the Organic Search slice is roughly comparable to the Clicks card above but won’t match exactly. Same colours as the Overview pie; slices under 2% are grouped as “Other” (hover for exact values).',
    queries: 'The Google searches this page showed up for (Search Console, up to 1,000 queries). Highlighted quick wins rank 4–20 on average; use “Show quick wins only” and focus on the ones with the most impressions.',
    channelTable: 'The same GA4 channel split as the pie, in exact numbers, with the change vs the previous period, engagement rate and revenue for each channel.',
    pageProducts: 'Merchant Center products mapped to this page, with their status and Google Shopping / free listing clicks in the date range. Same data as the Merchant Center tab, filtered to this page.',
    mcStatus: 'Current approval status of the products on these landing pages (not tied to the date range). Source: Merchant Center.',
    mcClicksByPage: 'Merchant Center clicks (left axis) and impressions (right axis) of each page’s products in Google Shopping / free product listings. Separate from the Search Console clicks on the Overview, which are web search results.',
    mcIssues: 'Problems Merchant Center reports for these products, grouped by issue. Disapproved blocks a product, demoted limits it, not impacted is informational.',
    mcProducts: 'All products linked from the landing pages, with status, availability, clicks and issues. Use the Landing page filter to narrow the list.',
    whatChanged: 'A plain-English summary of the last 28 days vs the 28 days before (not the selected dates), written by fixed rules (no AI, nothing estimated). Search and GA4 numbers cover the tracked landing pages only; the Google Ads sentence is site-wide. Green = better, red = worse, grey = neutral (ad spend). A sentence is left out when its data is missing.',
    trend: 'All tracked landing pages together over time: Search Console clicks, GA4 sessions or GA4 revenue (pick one with the buttons). Daily, or weekly sums when the range is over 60 days. The faint dashed line is the previous period, lined up day by day (day 1 with day 1). Scoped to the tracked pages, so totals match the cards above, not the whole site.',
    trendClicks: 'Show Google organic search clicks (Search Console) to the tracked pages. Search Console data is about 2 days behind, so the last days can be empty rather than zero.',
    trendSessions: 'Show GA4 sessions that started on a tracked landing page, from every channel. Same scope as the Sessions card.',
    trendRevenue: 'Show GA4 revenue from sessions that started on a tracked landing page. Same scope as the Revenue card; not the site-wide Google Ads revenue.',
    pageRevenue: 'Which landing pages bring buyers, not just visitors: GA4 sessions, purchases, revenue, conversion rate and revenue per session for visits that started on each page, with the revenue change vs the previous period. Click a header to sort. Same numbers as the Per page tab and the Scorecard export.',
  };

  // ---------- Scorecard table columns (key = column key in app.js) ----------
  T.scorecard = {
    page: 'The landing page. Click its name to open it in the Per page tab.',
    clicks: 'Clicks from Google organic search results to the page (Search Console). Roughly comparable to Sessions × Organic %, but won’t match exactly.',
    clicksChange: 'Δ = change in Search Console clicks vs the previous period of the same length. Green = up.',
    impressions: 'Times the page appeared in Google search results, clicked or not (Search Console). Visibility, not visits.',
    ctr: 'Click-through rate = Clicks ÷ Impressions (Search Console). Higher is better.',
    position: 'Average Google ranking of the page, weighted by impressions (Search Console). Lower is better; 1 = top result.',
    positionChange: 'Δ pos. = change in average position vs the previous period, in positions. A negative number means the page moved up (better) and is shown in green.',
    quickWins: 'Search queries where this page ranks on average in positions 4–20: close to page 1 / the top 3, so small improvements can bring more clicks. Many have very few impressions, so focus on the high-impression ones (Per page tab, “Show quick wins only”).',
    sessions: 'GA4 visits that started on this page, from all channels (search, ads, direct, email, social…).',
    sessionsChange: 'Δ = change in GA4 sessions vs the previous period of the same length. Green = up.',
    organicShare: 'Share of this page’s GA4 sessions from the Organic Search channel. Sessions × Organic % is the GA4 number closest to Search Console Clicks (GA4 also counts other search engines like Bing).',
    revenue: 'GA4 revenue from sessions that started on this page.',
    revenueChange: 'Δ = change in GA4 revenue vs the previous period of the same length. Green = up, red = down.',
    purchases: 'GA4 ecommerce purchases in sessions that started on this page (landing page attribution, not site-wide like the Google Ads purchases).',
    purchasesChange: 'Change in GA4 purchases vs the previous period of the same length. Green = up, red = down.',
    convRate: 'Purchases ÷ Sessions for visits that started on this page (GA4). Higher is better.',
    revenuePerSession: 'GA4 revenue ÷ GA4 sessions for this page: the average value of one visit. Higher is better.',
    mcProducts: 'Merchant Center products mapped to this page (see the Merchant Center tab).',
    mcIssues: 'Products on this page that are currently Limited or Disapproved in Merchant Center. Fix them on the Merchant Center tab.',
    mcClicks: 'Clicks on this page’s products in Google Shopping / free product listings in the period (Merchant Center). Not the same as Search Console Clicks, which are web search clicks to the page.',
  };

  // ---------- Per page: top search queries table (Search Console) ----------
  T.queries = {
    query: 'What people typed into Google when this page showed up (Search Console). “quick win” = average position 4–20.',
    position: 'Average ranking of this page for this query in Google. Lower is better; 4–20 counts as a quick win.',
    prevPosition: 'Average position for the same query in the previous period. Blank if the page didn’t show for it then.',
    positionChange: 'Change in average position for this query vs the previous period. Lower is better, so a negative number (moved up) is green ▲ and a positive one red ▼. Blank if the page didn’t show for the query then.',
    impressions: 'Times this page appeared in Google results for this query.',
    clicks: 'Clicks to this page from Google results for this query. All queries together add up to roughly the page’s Clicks card (Google hides some rare queries for privacy).',
    ctr: 'Clicks ÷ Impressions for this query.',
  };

  // ---------- Per page: channels table (GA4) ----------
  T.channels = {
    channel: 'GA4 default channel group: where the visit came from (Organic Search, Paid Search, Direct, Referral, Organic Social, Email…).',
    sessions: 'GA4 sessions that started on this page from this channel. The Organic Search row is the one to compare with Search Console clicks.',
    change: 'Change in this channel’s sessions vs the previous period of the same length.',
    engagementRate: 'Share of this channel’s sessions that were engaged (over 10 seconds, 2+ pages, or converted).',
    revenue: 'GA4 revenue from sessions from this channel that started on this page.',
  };

  // ---------- Merchant Center product table ----------
  T.products = {
    title: 'Product name and offer ID in Merchant Center. Click to open the product page.',
    status: 'Current Merchant Center status: Approved, Limited (has issues), Disapproved, Pending (in review) or Not eligible.',
    pages: 'Which landing page(s) this product is mapped to.',
    availability: 'Stock status sent to Merchant Center (in stock, out of stock…).',
    clicks: 'Clicks on this product in Google Shopping / free product listings in the period (Merchant Center). Separate from Search Console web search clicks.',
    impressions: 'Times this product was shown in Google Shopping / free product listings in the period (Merchant Center).',
    ctr: 'Merchant Center clicks ÷ impressions for this product.',
    issues: 'Problems Merchant Center reports for this product. Disapproved blocks it, demoted limits it.',
  };

  // ---------- Merchant Center issues table ----------
  T.issues = {
    severity: 'How serious the issue is: disapproved (product can’t show), demoted (shows less), not impacted (informational).',
    description: 'What Merchant Center says is wrong, with the affected attribute and a help link.',
    products: 'Number of products on these landing pages with this issue.',
    pages: 'Landing pages whose products have this issue.',
  };

  // ---------- Google Ads results (Overview) ----------
  // Data: GA4 Data API, which gets cost, ad clicks and impressions from Google Ads through GA4's Google Ads link.
  T.ads = {
    section: 'What the Google Ads campaigns brought in for the selected dates, from GA4 (which imports cost and ad clicks from Google Ads when the two are linked). Covers the whole site, because GA4 can’t split ad cost by landing page. Each card shows the change vs the previous period of the same length.',
    table: 'One row per Google Ads campaign: spend, clicks, the visits and purchases GA4 credits to it, revenue and ROAS, plus where its visitors landed. Click a header to sort. Numbers are site-wide, not limited to the tracked landing pages.',
    cost: 'Total Google Ads spend in the period, imported into GA4 from the linked Google Ads account (GA4 metric: Ads cost), in the GA4 property currency. The badge is the change vs the previous period; spending more isn’t good or bad by itself, so it stays grey.',
    adClicks: 'Clicks on your Google ads, as counted by Google Ads (GA4 metric: Ads clicks). Not the same as the Clicks card: that one is Search Console, organic Google search only, and never includes ads. Also not equal to Ads sessions: one visit can follow several clicks, and some clicks never load the page.',
    cpc: 'Average cost per click: Ad cost divided by Ad clicks, for all campaigns together. Lower is better: a green badge means clicks got cheaper vs the previous period.',
    sessions: 'GA4 sessions (visits) that GA4 attributes to a Google Ads campaign, on any page of the site. Different from the Sessions card above, which counts only visits starting on the tracked landing pages, from every channel. Usually a bit lower than Ad clicks.',
    purchases: 'Purchases (GA4 ecommerce purchase events) in sessions that came from Google Ads, on any page of the site, in the period.',
    revenue: 'GA4 revenue from sessions that came from Google Ads, whole site. Uses GA4’s session attribution, so it can differ from the conversion value in the Google Ads interface (different attribution model and conversion window).',
    roas: 'Return on ad spend: Ads revenue divided by Ad cost. 5.0× means every 1 dollar of ads brought 5 dollars of GA4 revenue. Higher is better. Google Ads may show a different ROAS because it uses its own conversion value and attribution.',
    costPerPurchase: 'Ad cost divided by the purchases from Google Ads sessions: what one sale cost in ads. Lower is better: a green badge means sales got cheaper vs the previous period.',
    paidSessions: 'GA4 sessions from paid Google channels (Paid Search, Cross-network, Paid Shopping, Paid Video, Display) on any page of the site. Shown because Google Ads isn’t linked to GA4, so cost and ad clicks aren’t available.',
    paidPurchases: 'Purchases (GA4 ecommerce purchase events) in sessions from paid Google channels, whole site. No cost per purchase without the Google Ads link.',
    paidRevenue: 'GA4 revenue from sessions from paid Google channels, whole site. No ROAS without the Google Ads link, because GA4 doesn’t know the ad cost.',
    convRate: 'Purchases divided by sessions, for paid Google traffic: the share of paid visits that ended in a purchase.',
    campaign: 'The Google Ads campaign name, as imported into GA4 from the linked Google Ads account.',
    utmCampaign: 'The campaign name from the ad link’s utm_campaign tag (GA4 session campaign), for paid Google traffic. With the Google Ads link this would be the real Ads campaign name.',
    colSessions: 'GA4 sessions from this campaign in the period, on any page of the site.',
    colSessionsChange: 'Change in this campaign’s sessions vs the previous period of the same length. “new” = no sessions in the previous period.',
    colAdClicks: 'Clicks on this campaign’s ads, counted by Google Ads and imported into GA4. Not Search Console clicks (those are organic only).',
    colCost: 'What this campaign spent in the period (Google Ads cost imported into GA4).',
    colCpc: 'This campaign’s average cost per click: cost divided by ad clicks. Lower is better.',
    colPurchases: 'GA4 purchases in sessions from this campaign, whole site.',
    colRevenue: 'GA4 revenue from sessions from this campaign, whole site (GA4 session attribution).',
    colRoas: 'This campaign’s return on ad spend: revenue divided by cost. Higher is better; under 1.0× means it cost more than it brought in.',
    colCostPerPurchase: 'This campaign’s ad cost divided by its purchases. Lower is better; “—” when it had no purchases.',
    colConvRate: 'Purchases divided by sessions for this campaign: share of its visits that bought something.',
    colTracked: 'How many of this campaign’s sessions started on one of the dashboard’s tracked landing pages (the rest landed elsewhere on the site).',
    colTopPages: 'The pages this campaign’s visitors landed on most, with GA4 sessions. Tracked landing pages are links to their own page view.',
  };

  // ---------- Revenue & conversion per landing page (Overview table) ----------
  T.pageRevenue = {
    page: 'The landing page. Click its name to open it in the Per page tab.',
    sessions: 'GA4 sessions that started on this page, from every channel. Same as Sessions on the Scorecard.',
    purchases: 'GA4 ecommerce purchases in sessions that started on this page. Landing page attribution: not the same as the site-wide Google Ads purchases above.',
    revenue: 'GA4 revenue from sessions that started on this page. All pages together equal the Revenue card.',
    convRate: 'Conversion rate = Purchases ÷ Sessions for this page (GA4). Higher is better; compare pages with each other, not with the Ads conv. rate (site-wide, ads only).',
    revenuePerSession: 'Revenue ÷ Sessions: what one visit to this page is worth on average (GA4). Higher is better.',
    revenueChange: 'Change in this page’s GA4 revenue vs the previous period of the same length. Green ▲ = up, red ▼ = down; “new” = no revenue before.',
  };

  // ---------- Excel export header notes (falls back to T.scorecard for the same key) ----------
  T.export = {
    page: 'The landing page.',
    url: 'Full address of the landing page.',
    clicksChange: 'Change in Search Console clicks vs the previous period of the same length.',
    impressionsChange: 'Change in Search Console impressions vs the previous period of the same length.',
    positionChange: 'Change in average position vs the previous period, in positions. Negative = moved up (better).',
    quickWins: 'Search queries where this page ranks on average in positions 4–20: close to page 1 / the top 3, so small improvements can bring more clicks. Focus on the high-impression ones.',
    topQuickWin: 'The quick-win query (position 4–20) with the most impressions.',
    sessionsChange: 'Change in GA4 sessions vs the previous period of the same length.',
    engagementRate: 'Share of GA4 sessions starting on this page that were engaged (over 10 seconds, 2+ pages, or converted).',
    revenueChange: 'Change in GA4 revenue vs the previous period of the same length.',
    revenuePrev: 'GA4 revenue from sessions that started on this page in the previous period of the same length.',
    mcImpressions: 'Times this page’s products were shown in Google Shopping / free product listings in the period (Merchant Center).',
  };

  const get = (key) => { const [s, k] = String(key).split('.'); return (T[s] && T[s][k]) || ''; };
  const api = { TIPS: T, tip: get };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.SHP_TIPS = api;
})(typeof window !== 'undefined' ? window : this);
