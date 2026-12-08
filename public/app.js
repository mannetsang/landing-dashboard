/* Superhairpieces landing page dashboard – frontend (vanilla JS + Chart.js) */
(function () {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const main = $('#main');
  const TZ = 'America/Toronto';
  const INS = window.SHP_INSIGHTS; // summary sentences, trend shaping, page revenue rows (public/insights.js)
  const CH = window.SHP_CHANNELS || { colorFor: () => '#9aa5ad', pieData: null }; // channel colours + pie grouping (public/channels.js)
  const state = { trendMetric: localStorage.getItem('shp.trend') || 'clicks', range: localStorage.getItem('shp.range') || '90d', start: '', end: '', meta: null, fresh: false, charts: [] };
  if (new URLSearchParams(location.search).get('fresh') === '1') {
    state.fresh = true; // first load after sign-in bypasses the server cache
    history.replaceState(null, '', location.pathname + location.hash);
  }

  // ---------- formatting ----------
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const fInt = (v) => (v == null ? '—' : nf0.format(v));
  const fPct = (v, d = 1) => (v == null ? '—' : (v * 100).toFixed(d) + '%');
  const fPos = (v) => (v == null ? '—' : nf1.format(v));
  let currency = 'USD';
  const fMoney = (v) => (v == null ? '—' : new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: v >= 1000 ? 0 : 2 }).format(v));
  const fSec = (v) => (v == null ? '—' : v >= 60 ? `${Math.floor(v / 60)}m ${Math.round(v % 60)}s` : `${Math.round(v)}s`);
  const fTime = (iso) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
  const fDate = (s) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(s + 'T00:00:00Z'));
  const change = (cur, prev) => (cur == null || prev == null || prev === 0 ? null : (cur - prev) / prev);
  function deltaHtml(cur, prev, { invert = false, abs = false, neutral = false, unit = '' } = {}) {
    if (cur == null || prev == null) return '<span class="delta flat">no prior data</span>';
    let d, txt;
    if (abs) { d = cur - prev; txt = (d > 0 ? '+' : '') + (unit ? d.toFixed(2) : nf1.format(d)) + unit; } else {
      if (!prev) return cur ? '<span class="delta flat">new</span>' : '<span class="delta flat">• 0</span>';
      d = (cur - prev) / prev; txt = (d > 0 ? '+' : '') + (d * 100).toFixed(1) + '%';
    }
    const good = invert ? d < 0 : d > 0;
    const cls = Math.abs(d) < 0.005 || neutral ? 'flat' : good ? 'up' : 'down';
    const word = Math.abs(d) < 0.005 ? 'no change' : neutral ? (d > 0 ? 'higher' : 'lower') : good ? 'better' : 'worse';
    return `<span class="delta ${cls}" title="vs previous period"><span aria-hidden="true">${d > 0 ? '▲' : d < 0 ? '▼' : '•'}</span> ${txt}<span class="sr-only"> (${word} than previous period)</span></span>`;
  }

  // ---------- tooltips (texts live in public/tips.js) ----------
  // Hovering / focusing / tapping the label itself (tab name, KPI title, chart title, column header) shows
  // its explanation in one floating role=tooltip bubble anchored right next to that label.
  const TIP = (window.SHP_TIPS && window.SHP_TIPS.tip) || (() => '');
  // Label attributes: data-tip=<key>. Plain labels also get tabindex=0 so keyboard users can reach them.
  const tipAttr = (key, focusable) => (TIP(key) ? ` data-tip="${esc(key)}"${focusable ? ' tabindex="0"' : ''}` : '');
  const pop = document.createElement('div');
  pop.className = 'tip-pop'; pop.id = 'tipPop'; pop.setAttribute('role', 'tooltip'); pop.hidden = true;
  // Positioning is set inline, so the bubble is anchored even if an old/cached styles.css is in use
  // (without .tip-pop{position:fixed} it used to fall to the end of <body>, i.e. the bottom of the page).
  Object.assign(pop.style, { position: 'fixed', zIndex: '1000', left: '0px', top: '0px', maxWidth: 'min(320px, calc(100vw - 16px))', boxSizing: 'border-box',
    padding: '9px 12px', borderRadius: '9px', background: '#2b2724', color: '#fff', fontSize: '13px', lineHeight: '1.45', whiteSpace: 'normal', pointerEvents: 'none', margin: '0' });
  document.body.appendChild(pop);
  let tipOn = null, tipPinned = false, tipTimer = 0;
  function showTip(el, pin) {
    const text = TIP(el.dataset.tip); if (!text) return;
    if (tipOn && tipOn !== el) tipOn.removeAttribute('aria-describedby');
    tipOn = el; tipPinned = !!pin;
    pop.textContent = text;
    pop.style.visibility = 'hidden'; pop.hidden = false; pop.style.left = '0px'; pop.style.top = '0px';
    const r = el.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight, vw = document.documentElement.clientWidth, vh = window.innerHeight;
    const left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, vw - w - 8));
    const below = r.bottom + 8 + h <= vh - 8 || r.top - 8 - h < 8;
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(below ? r.bottom + 8 : r.top - 8 - h)}px`;
    pop.dataset.side = below ? 'below' : 'above';
    pop.style.setProperty('--arrow-x', `${Math.round(Math.max(10, Math.min(r.left + r.width / 2 - left, w - 10)))}px`);
    pop.style.visibility = '';
    el.setAttribute('aria-describedby', 'tipPop');
  }
  function hideTip() { clearTimeout(tipTimer); if (tipOn) tipOn.removeAttribute('aria-describedby'); tipOn = null; tipPinned = false; pop.hidden = true; }
  const tipFor = (el) => (el && el.closest ? el.closest('[data-tip]') : null);
  const HOVER_DELAY = 150; // ms; avoids flicker when the pointer just passes over a label
  const later = (fn, ms) => { clearTimeout(tipTimer); tipTimer = setTimeout(fn, ms); };
  // Tap/click: a plain label toggles its tip (mobile). Links (tabs) and sort buttons keep their own action.
  document.addEventListener('click', (e) => {
    clearTimeout(tipTimer);
    const t = tipFor(e.target);
    if (t && !t.closest('a,button')) { if (tipOn === t && tipPinned) hideTip(); else showTip(t, true); return; }
    if (tipOn && !pop.contains(e.target)) hideTip();
  }, true);
  document.addEventListener('mouseover', (e) => {
    if (tipPinned) return;
    const t = tipFor(e.target);
    if (t) { if (t !== tipOn) later(() => t.isConnected && showTip(t, false), HOVER_DELAY); else clearTimeout(tipTimer); }
  });
  document.addEventListener('mouseout', (e) => {
    if (tipPinned) return;
    const t = tipFor(e.target); if (!t || tipFor(e.relatedTarget) === t) return; // still on the same label
    if (t === tipOn) later(hideTip, 100); else clearTimeout(tipTimer);
  });
  document.addEventListener('focusin', (e) => { const t = tipFor(e.target); if (t && t === e.target && tipOn !== t) { clearTimeout(tipTimer); showTip(t, false); } });
  document.addEventListener('focusout', (e) => { const t = tipFor(e.target); if (t && t === tipOn && !tipPinned) hideTip(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && tipOn) hideTip(); });
  let tipRaf = 0; // keep the bubble attached to its label while the page or a table scrolls
  const tipFollow = () => { if (!tipOn || tipRaf) return; tipRaf = requestAnimationFrame(() => { tipRaf = 0; if (tipOn && tipOn.isConnected) showTip(tipOn, tipPinned); else hideTip(); }); };
  window.addEventListener('scroll', tipFollow, true);
  window.addEventListener('resize', tipFollow);
  // top navigation tabs: the link itself is the tooltip target (clicking still switches tab)
  document.querySelectorAll('nav.tabs a[data-tab]').forEach((a) => { if (TIP(`tabs.${a.dataset.tab}`)) a.setAttribute('data-tip', `tabs.${a.dataset.tab}`); });
  const h2 = (text, key, style) => `<h2${style ? ` style="${style}"` : ''}><span class="tip-label"${tipAttr(key, true)}>${esc(text)}</span></h2>`;

  // ---------- API ----------
  function qs(extra = {}) {
    const p = new URLSearchParams({ range: state.range });
    if (state.range === 'custom') { p.set('start', state.start); p.set('end', state.end); }
    if (state.fresh) p.set('refresh', '1');
    for (const [k, v] of Object.entries(extra)) p.set(k, v);
    return p.toString();
  }
  async function api(path, extra) {
    const r = await fetch(`${path}?${extra ? qs(extra) : qs()}`, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    if (r.status === 401) { location.href = '/login'; throw new Error('login required'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    return j;
  }

  // ---------- UI pieces ----------
  function destroyCharts() { state.charts.forEach((c) => c.destroy()); state.charts = []; }
  function chart(canvas, cfg) {
    Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
    Chart.defaults.color = '#4a433d';
    const still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    cfg.options = Object.assign({ responsive: true, maintainAspectRatio: false, animation: still ? false : { duration: 250 } }, cfg.options || {});
    const c = new Chart(canvas, cfg); state.charts.push(c); return c;
  }
  // Pie of GA4 sessions by channel. Slices under 2% are grouped into "Other"; tooltips keep exact values.
  const pieBox = (id, aria) => `<div class="chart-box tall pie-box" data-pie="${id}"><canvas id="${id}" role="img" aria-label="${esc(aria)}"></canvas></div>`;
  function channelPie(id, counts) {
    try { return channelPieInner(id, counts); } catch (e) {
      console.warn('channel pie failed', e); // never let one chart break the rest of the view
      const box = document.querySelector(`[data-pie="${id}"]`);
      if (box) box.outerHTML = '<p class="muted pie-empty">The channel chart could not be drawn. The channel table has the same numbers.</p>';
      return null;
    }
  }
  function channelPieInner(id, counts) {
    const box = document.querySelector(`[data-pie="${id}"]`);
    if (!box) return null;
    if (!CH.pieData || !window.Chart) throw new Error('channels.js / Chart.js not loaded');
    const pd = CH.pieData(counts);
    const totalEl = box.parentElement.querySelector('[data-pie-total]');
    if (totalEl) totalEl.textContent = pd.total ? `${fInt(pd.total)} GA4 sessions in this period` : '';
    if (!pd.total) { box.outerHTML = '<p class="muted pie-empty">No GA4 sessions started on these pages in this period, so there is nothing to split by channel.</p>'; return null; }
    const pctTxt = (x) => (x * 100 >= 10 ? (x * 100).toFixed(0) : (x * 100).toFixed(1)) + '%';
    const narrow = box.clientWidth < 520;
    $('#' + id).setAttribute('aria-label', `${$('#' + id).getAttribute('aria-label')}: ${pd.slices.map((x) => `${x.channel} ${pctTxt(x.share)} (${fInt(x.sessions)} sessions)`).join(', ')}`);
    return chart($('#' + id), { type: 'pie', data: { labels: pd.labels, datasets: [{ data: pd.values, backgroundColor: pd.colors, borderColor: '#fff', borderWidth: 2 }] },
      options: { plugins: {
        legend: { position: narrow ? 'bottom' : 'right', labels: { boxWidth: 12, padding: 10, generateLabels: (c) => pd.slices.map((x, i) => ({
          text: `${x.channel}  ${pctTxt(x.share)} · ${fInt(x.sessions)}`, fillStyle: pd.colors[i], strokeStyle: '#fff', lineWidth: 1, hidden: !c.getDataVisibility(i), index: i })) },
          onClick: (e, item, legend) => { legend.chart.toggleDataVisibility(item.index); legend.chart.update(); } },
        tooltip: { callbacks: {
          label: (ctx) => { const x = pd.slices[ctx.dataIndex]; return ` ${x.channel}: ${fInt(x.sessions)} sessions (${(x.share * 100).toFixed(1)}%)`; },
          afterLabel: (ctx) => { const x = pd.slices[ctx.dataIndex]; return x.channel === 'Other' ? x.members.map((m) => `   ${m.channel}: ${fInt(m.sessions)} (${(m.share * 100).toFixed(2)}%)`) : ''; } } } } } });
  }
  // Organic Search (GA4 visits) next to Search Console clicks for the same dates; '—' when a source is pending.
  const gscCompare = (organic, clicks) => `<p class="pie-compare" data-compare><span class="ch-dot" style="background:${CH.colorFor('Organic Search')}" aria-hidden="true"></span><span class="tip-label"${tipAttr('charts.gscCompare', true)}>Organic Search</span>: <b data-organic>${organic == null ? '—' : fInt(organic)}</b> visits (GA4) · <b data-gsc-clicks>${clicks == null ? '—' : fInt(clicks)}</b> Google clicks (Search Console)</p>`;
  const ga4PendingNote = (src) => `<p class="muted pie-empty">${src && src.notConfigured ? 'GA4 is not configured yet' : 'GA4 access is pending'}, so no channel split is shown. Nothing here is estimated.</p>`;

  function sourceChips(sources) {
    return `<div class="chips" aria-label="Data source status">${Object.values(sources).map((s) => {
      const cls = s.ok ? '' : s.pending ? 'pend' : 'err';
      const txt = s.ok ? `connected${s.site ? ` · ${esc(s.site)}` : ''}${s.via ? ` · ${esc(s.via)}` : ''}` : s.notConfigured ? 'not configured' : s.pending ? 'access pending' : 'error';
      return `<span class="chip ${cls}"><span class="dot" aria-hidden="true"></span><b>${esc(s.name)}</b> ${txt}</span>`;
    }).join('')}</div>`;
  }
  function pendingCard(s) {
    if (!s || s.ok) return '';
    const title = s.notConfigured ? `Not configured yet: ${s.name}` : s.pending ? `Access pending for ${s.name}` : `Couldn’t load ${s.name} right now`;
    const reg = s.needsRegistration ? `
      <form class="reg" data-reg>
        <p><b>One-time step:</b> the Merchant API needs this Google Cloud project registered with the Merchant Center account. Enter a developer contact email and click Register (only once).</p>
        <label for="regEmail">Developer contact email</label>
        <input id="regEmail" type="email" required placeholder="name@superhairpieces.com" style="padding:7px;border:1px solid #cfc6ba;border-radius:8px;min-width:240px">
        <button class="btn" type="submit">Register project</button> <span data-regmsg role="status"></span>
      </form>` : '';
    return `<section class="card ${s.pending ? 'pending' : 'errorcard'}" role="status">
      <h3>${esc(title)}</h3>
      <p>${s.pending ? 'No numbers are shown for this source until access works. Nothing here is estimated.' : 'This is usually temporary. Try “Refresh now” in a minute.'}</p>
      ${s.hint ? `<p><b>To fix:</b> ${esc(s.hint)}</p>` : ''}${reg}
      <details><summary>Technical details</summary><code>${esc(s.message)}</code></details>
    </section>`;
  }
  function kpi(label, value, deltaH, src, tipKey) {
    return `<div class="card kpi"><div class="label"><span class="tip-label"${tipKey ? tipAttr(tipKey, true) : ''}>${esc(label)}</span></div><div class="value">${value}</div>${deltaH || ''}<div class="src">${esc(src || '')}</div></div>`;
  }
  function setUpdated(sources) {
    const times = Object.values(sources || {}).filter((s) => s.ok && s.fetchedAt).map((s) => s.fetchedAt).sort();
    $('#updated').innerHTML = times.length ? `Last updated <b>${esc(fTime(times[0]))}</b> <span class="muted">(Toronto time)</span>` : 'No live data yet';
  }
  function rangeLabel(r) { return `${fDate(r.start)} – ${fDate(r.end)} <span class="muted">· compared with ${fDate(r.prevStart)} – ${fDate(r.prevEnd)}</span>`; }

  // sortable table
  function sortableTable({ caption, columns, rows, sortKey, sortDir = 'desc', rowClass, limit = 0 }) {
    const wrap = document.createElement('div');
    wrap.className = 'table-wrap';
    let key = sortKey, dir = sortDir, showAll = !limit;
    function draw() {
      const col = columns.find((c) => c.key === key);
      const sorted = rows.slice();
      if (col) sorted.sort((a, b) => {
        const va = col.sort ? col.sort(a) : a[key], vb = col.sort ? col.sort(b) : b[key];
        if (va == null && vb == null) return 0; if (va == null) return 1; if (vb == null) return -1;
        const r = typeof va === 'number' ? va - vb : String(va).localeCompare(String(vb));
        return dir === 'asc' ? r : -r;
      });
      wrap.innerHTML = `<table>${caption ? `<caption>${caption}</caption>` : ''}<thead><tr>${columns.map((c) => `<th scope="col" class="${c.num ? 'num' : ''}" ${c.nosort ? '' : `aria-sort="${c.key === key ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}"`}>${c.nosort ? `<span class="tip-label"${c.tip ? tipAttr(c.tip, true) : ''}>${esc(c.label)}</span>` : `<button type="button" data-k="${c.key}"${c.tip ? tipAttr(c.tip) : ''}>${esc(c.label)}<span class="arrow" aria-hidden="true"></span></button>`}</th>`).join('')}</tr></thead>
        <tbody>${sorted.length ? (showAll ? sorted : sorted.slice(0, limit)).map((r) => `<tr class="${rowClass ? rowClass(r) : ''}">${columns.map((c) => `<td class="${c.num ? 'num' : ''}">${c.html ? c.html(r) : esc(c.fmt ? c.fmt(r[c.key], r) : r[c.key])}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${columns.length}" class="muted">No rows for this period.</td></tr>`}</tbody></table>${!showAll && sorted.length > limit ? `<button type="button" class="btn more" data-more>Show all ${sorted.length} rows</button>` : ''}`;
      const more = wrap.querySelector('[data-more]');
      if (more) more.addEventListener('click', () => { showAll = true; draw(); });
      wrap.querySelectorAll('th button[data-k]').forEach((b) => b.addEventListener('click', () => {
        const k = b.dataset.k; if (k === key) dir = dir === 'asc' ? 'desc' : 'asc'; else { key = k; dir = columns.find((c) => c.key === k).num ? 'desc' : 'asc'; }
        draw(); const nb = wrap.querySelector(`th button[data-k="${k}"]`); if (nb) nb.focus();
      }));
    }
    draw();
    return wrap;
  }

  function wireRegistration(root) {
    root.querySelectorAll('form[data-reg]').forEach((f) => f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = f.querySelector('[data-regmsg]');
      msg.textContent = 'Registering…';
      const r = await fetch('/api/merchant/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: f.querySelector('input').value }) });
      const j = await r.json().catch(() => ({}));
      msg.textContent = r.ok ? 'Done. It can take a few minutes; then click “Refresh now”.' : `Failed: ${j.error || r.status}`;
    }));
  }

  // ---------- views ----------
  function totalsGsc(ov, which) {
    let c = 0, i = 0, pw = 0;
    for (const p of Object.values(ov.gsc.pages)) { const x = p[which]; c += x.clicks; i += x.impressions; pw += (x.position || 0) * x.impressions; }
    return { clicks: c, impressions: i, ctr: i ? c / i : null, position: i ? pw / i : null };
  }
  function totalsGa(ov, which) {
    const t = { sessions: 0, keyEvents: 0, totalRevenue: 0, purchases: 0 };
    for (const p of Object.values(ov.ga4.pages)) for (const k in t) t[k] += p[which][k] || 0;
    return t;
  }

  // ---------- What changed (Overview): rule-based sentences from public/insights.js ----------
  function summaryPart(x) {
    if (typeof x === 'string') return esc(x);
    const arrow = x.t.charAt(0), rest = x.t.slice(1);
    return `<b class="chg ${esc(x.cls)}"><span aria-hidden="true">${esc(arrow)}</span>${esc(rest)}<span class="sr-only"> (${esc(x.sr)})</span></b>`;
  }
  function summaryHtml(ov, ad) {
    let sum = null;
    try { sum = INS ? INS.buildSummary(ov, ad && !ad.error ? ad : null, { currency }) : null; } catch (e) { console.warn('summary failed', e); }
    const body = sum && sum.sentences.length ? `<p class="summary-text" data-summary>${sum.sentences.map((s) => s.map(summaryPart).join('')).join(' ')}</p>`
      : '<p class="muted" data-summary>No summary yet: Search Console and GA4 data are both unavailable for these dates.</p>';
    const when = ov && ov.range ? `<p class="sub">Last 4 weeks: ${rangeLabel(ov.range)}</p>` : '';
    return `<section class="card summary-card" aria-labelledby="whatChanged"><h2 id="whatChanged"><span class="tip-label"${tipAttr('charts.whatChanged', true)}>What changed</span></h2>${when}${body}</section>`;
  }

  // ---------- Trend (Overview): all tracked pages together, current vs previous period ----------
  const TREND = {
    clicks: { label: 'Clicks', src: 'Search Console', tip: 'charts.trendClicks', fmt: (v) => fInt(v), color: '#2b2724' },
    sessions: { label: 'Sessions', src: 'GA4', tip: 'charts.trendSessions', fmt: (v) => fInt(v), color: '#8c6b45' },
    revenue: { label: 'Revenue', src: 'GA4', tip: 'charts.trendRevenue', fmt: (v) => fMoney(v), color: '#24693f' },
  };
  function trendHtml(tr) {
    if (!tr || tr.error) return `<section class="card trend-card">${h2('Trend', 'charts.trend')}<p class="muted">The trend couldn’t be loaded right now${tr && tr.error ? ` (${esc(tr.error)})` : ''}. Try “Refresh now”.</p></section>`;
    const avail = Object.keys(TREND).filter((k) => tr.metrics[k]);
    if (!avail.length) return `<section class="card trend-card">${h2('Trend', 'charts.trend')}<p class="muted">Search Console and GA4 are both unavailable, so there is no trend to show. Nothing is estimated.</p></section>`;
    if (!avail.includes(state.trendMetric)) state.trendMetric = avail[0];
    const btns = Object.entries(TREND).map(([k, m]) => `<button type="button" class="seg-btn" data-metric="${k}" aria-pressed="${k === state.trendMetric}"${tr.metrics[k] ? '' : ' disabled'}${tipAttr(m.tip)}>${m.label}</button>`).join('');
    return `<section class="card trend-card"><div class="row">${h2(`Trend (${tr.granularity === 'week' ? 'weekly' : 'daily'})`, 'charts.trend', 'margin:0')}<div class="seg" role="group" aria-label="Trend metric">${btns}</div></div>
      <p class="sub trend-sub" data-trend-sub></p><div class="chart-box"><canvas id="cTrendAll" role="img" aria-label="Line chart of the selected metric for all tracked landing pages, current period vs previous period"></canvas></div></section>`;
  }
  function drawTrend(tr) {
    const k = state.trendMetric, m = TREND[k], s = tr.metrics[k];
    if (!s || !$('#cTrendAll')) return;
    state.charts = state.charts.filter((c) => { if (c.canvas && c.canvas.id === 'cTrendAll') { c.destroy(); return false; } return true; });
    const sum = (a) => a.reduce((x, y) => x + (y || 0), 0);
    const cur = sum(s.current), prev = sum(s.previous);
    const missing = s.current.filter((v) => v == null).length;
    $('[data-trend-sub]').innerHTML = `${m.src} · tracked landing pages only · total <b>${m.fmt(cur)}</b> vs ${m.fmt(prev)} in the previous period ${deltaHtml(cur, prev)}${missing ? ` <span class="muted">· last ${missing} ${tr.granularity === 'week' ? 'week' : 'day'}${missing === 1 ? '' : 's'} not in Search Console yet</span>` : ''}`;
    const short = (d) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(new Date(d + 'T00:00:00Z'));
    const span = (i, starts) => {
      if (tr.granularity !== 'week') return fDate(starts[i]);
      const len = Math.round((Date.parse(tr.ends[i]) - Date.parse(tr.labels[i])) / 86400000);
      const end = new Date(Date.parse(starts[i] + 'T00:00:00Z') + len * 86400000).toISOString().slice(0, 10);
      return `${short(starts[i])} – ${fDate(end)}${len < 6 ? ' (partial week)' : ''}`;
    };
    chart($('#cTrendAll'), { type: 'line', data: { labels: tr.labels.map(short), datasets: [
      { label: `${m.label} – selected dates`, data: s.current, borderColor: m.color, backgroundColor: m.color, tension: .25, pointRadius: tr.granularity === 'week' ? 3 : 0, borderWidth: 2.2, spanGaps: false },
      { label: `${m.label} – previous period`, data: s.previous, borderColor: 'rgba(107,99,91,.55)', backgroundColor: 'rgba(107,99,91,.55)', borderDash: [6, 4], tension: .25, pointRadius: 0, borderWidth: 1.5 }] },
      options: { interaction: { mode: 'index', intersect: false }, scales: { x: { ticks: { maxTicksLimit: 10 } }, y: { beginAtZero: true, ticks: { callback: (v) => m.fmt(v) } } },
        plugins: { legend: { position: 'bottom', labels: { boxWidth: 14 } }, tooltip: { callbacks: {
          title: (items) => (items.length ? `${tr.granularity === 'week' ? 'Week ' : ''}${span(items[0].dataIndex, tr.labels)}` : ''),
          label: (it) => (it.datasetIndex === 0 ? ` Selected: ${it.raw == null ? 'not in yet' : m.fmt(it.raw)}` : ` Previous (${span(it.dataIndex, tr.prevLabels)}): ${it.raw == null ? '—' : m.fmt(it.raw)}`),
          footer: () => [`${m.src} · tracked landing pages only`, tr.granularity === 'week' ? 'Weekly sums (range over 60 days)' : 'Daily'],
        } } } } });
  }
  function wireTrend(tr) {
    if (!tr || tr.error || !$('#cTrendAll')) return;
    document.querySelectorAll('.trend-card .seg-btn').forEach((b) => b.addEventListener('click', () => {
      state.trendMetric = b.dataset.metric; localStorage.setItem('shp.trend', state.trendMetric);
      document.querySelectorAll('.trend-card .seg-btn').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      drawTrend(tr);
    }));
    drawTrend(tr);
  }

  // ---------- Revenue & conversion per landing page (Overview) ----------
  function pageRevenueTable(ov) {
    const rows = INS.pageRevenueRows(ov.pages, ov.ga4.pages);
    return sortableTable({ caption: '<span class="sr-only">Revenue and conversion per landing page</span>', rows, sortKey: 'revenue', columns: [
      { key: 'page', label: 'Page', tip: 'pageRevenue.page', html: (r) => `<a href="#/page/${r.key}">${esc(r.page)}</a>` },
      { key: 'sessions', label: 'Sessions', tip: 'pageRevenue.sessions', num: true, fmt: fInt },
      { key: 'purchases', label: 'Purchases', tip: 'pageRevenue.purchases', num: true, fmt: fInt },
      { key: 'revenue', label: 'Revenue', tip: 'pageRevenue.revenue', num: true, fmt: fMoney },
      { key: 'convRate', label: 'Conv. rate', tip: 'pageRevenue.convRate', num: true, fmt: (v) => fPct(v, 2) },
      { key: 'revenuePerSession', label: 'Revenue / session', tip: 'pageRevenue.revenuePerSession', num: true, fmt: fMoney },
      { key: 'revenueChange', label: 'Revenue vs prev.', tip: 'pageRevenue.revenueChange', num: true, sort: (r) => (r.revenueChange == null ? (r.revenue ? Infinity : null) : r.revenueChange), html: (r) => (r.revenue == null ? '—' : deltaHtml(r.revenue, r.revenuePrev)) }] });
  }

  // ---------- Google Ads (GA4's Google Ads link; site-wide per campaign) ----------
  const fRoas = (v) => (v == null ? '—' : nf1.format(v) + '×');
  const ADS_LINK_HOW = 'To see cost, ad clicks, CPC and ROAS: in GA4 go to Admin › Product links › Google Ads links › Link, pick the Superhairpieces Google Ads account and keep auto-tagging on in Google Ads.';
  function adsCards(a) {
    const c = a.totals.current, p = a.totals.previous;
    if (a.mode === 'ads') {
      const src = 'GA4 · Google Ads';
      return (a.costAvailable ? kpi('Ad cost', fMoney(c.cost), deltaHtml(c.cost, p.cost, { neutral: true }), src, 'ads.cost')
        + kpi('Ad clicks', fInt(c.adClicks), deltaHtml(c.adClicks, p.adClicks), src, 'ads.adClicks')
        + kpi('Avg CPC', fMoney(c.cpc), deltaHtml(c.cpc, p.cpc, { invert: true }), `${src} · lower is better`, 'ads.cpc') : '')
        + kpi('Ads sessions', fInt(c.sessions), deltaHtml(c.sessions, p.sessions), `${src} · all pages`, 'ads.sessions')
        + kpi('Ads purchases', fInt(c.purchases), deltaHtml(c.purchases, p.purchases), `${src} · all pages`, 'ads.purchases')
        + kpi('Ads revenue', fMoney(c.revenue), deltaHtml(c.revenue, p.revenue), `${src} · all pages`, 'ads.revenue')
        + (a.costAvailable ? kpi('ROAS', fRoas(c.roas), deltaHtml(c.roas, p.roas), `${src} · revenue ÷ cost`, 'ads.roas')
        + kpi('Cost per purchase', fMoney(c.costPerPurchase), deltaHtml(c.costPerPurchase, p.costPerPurchase, { invert: true }), `${src} · lower is better`, 'ads.costPerPurchase') : '');
    }
    const src = 'GA4 · paid Google channels';
    return kpi('Paid sessions', fInt(c.sessions), deltaHtml(c.sessions, p.sessions), src, 'ads.paidSessions')
      + kpi('Paid purchases', fInt(c.purchases), deltaHtml(c.purchases, p.purchases), src, 'ads.paidPurchases')
      + kpi('Paid revenue', fMoney(c.revenue), deltaHtml(c.revenue, p.revenue), src, 'ads.paidRevenue')
      + kpi('Paid conv. rate', fPct(c.convRate, 2), deltaHtml(c.convRate, p.convRate), `${src} · purchases ÷ sessions`, 'ads.convRate');
  }
  function adsSection(ad, gaSrc) {
    const a = ad && ad.ads;
    let h = `<section class="ads-block" id="adsResults" aria-labelledby="adsH">${h2('Google Ads results', 'ads.section').replace('<h2', '<h2 id="adsH"')}`;
    if (!a) {
      const s = (ad && ad.sources && ad.sources.ga4) || gaSrc;
      return h + `<p class="card ads-note" role="status" data-ads-note>Google Ads results come from GA4, and ${s && s.notConfigured ? 'GA4 is not configured yet' : s && s.ok === false && !s.pending ? 'GA4 couldn’t be loaded right now' : 'GA4 access is pending'}. Nothing here is estimated.</p></section>`;
    }
    if (a.mode === 'none') return h + `<p class="card ads-note" role="status" data-ads-note><b>Google Ads isn’t linked to GA4</b> (or ran no ads in this period): GA4 has no Google Ads campaigns, no ad cost and no paid Google traffic for these dates, so no Ads numbers are shown (not zeros). ${esc(ADS_LINK_HOW)}</p></section>`;
    h += `<p class="sub">${a.mode === 'ads' ? `Per Google Ads campaign, from GA4’s Google Ads link · ${esc(a.scope)}` : 'Paid Google traffic in GA4 (Paid Search, Cross-network, Shopping, Video, Display), grouped by UTM campaign.'}</p>`;
    if (a.mode === 'channels') h += `<p class="card ads-note" role="status" data-ads-note><b>Google Ads isn’t linked to GA4</b>, so ad cost, ad clicks, CPC, ROAS and cost per purchase aren’t available (shown as “—”, never estimated). ${esc(ADS_LINK_HOW)}</p>`;
    a.notes.forEach((n) => { h += `<p class="sub" data-ads-note>ⓘ ${esc(n)}</p>`; });
    return h + `<div class="grid kpis ads-kpis">${adsCards(a)}</div></section>`;
  }
  const adsPagesHtml = (r) => (r.topPages.length ? `<ul class="lp-list">${r.topPages.map((p) => `<li>${p.tracked ? `<a href="#/page/${esc(p.tracked)}">${esc(p.label)}</a>` : `<span class="lp-path">${esc(p.path)}</span>`} <span class="muted">${fInt(p.sessions)}</span></li>`).join('')}</ul>` : '—');
  function adsTable(a) {
    const isAds = a.mode === 'ads', cost = isAds && a.costAvailable;
    const cols = [
      { key: 'campaign', label: isAds ? 'Campaign' : 'Campaign (UTM)', tip: isAds ? 'ads.campaign' : 'ads.utmCampaign' },
      { key: 'sessions', label: 'Sessions', tip: 'ads.colSessions', num: true, fmt: fInt },
      { key: 'sessionsChange', label: 'Δ', tip: 'ads.colSessionsChange', num: true, sort: (r) => change(r.sessions, r.prevSessions), html: (r) => deltaHtml(r.sessions, r.prevSessions) },
      ...(cost ? [
        { key: 'adClicks', label: 'Ad clicks', tip: 'ads.colAdClicks', num: true, fmt: fInt },
        { key: 'cost', label: 'Cost', tip: 'ads.colCost', num: true, fmt: fMoney },
        { key: 'cpc', label: 'CPC', tip: 'ads.colCpc', num: true, fmt: fMoney }] : []),
      { key: 'purchases', label: 'Purchases', tip: 'ads.colPurchases', num: true, fmt: fInt },
      { key: 'revenue', label: 'Revenue', tip: 'ads.colRevenue', num: true, fmt: fMoney },
      ...(cost ? [
        { key: 'roas', label: 'ROAS', tip: 'ads.colRoas', num: true, fmt: fRoas },
        { key: 'costPerPurchase', label: 'Cost / purchase', tip: 'ads.colCostPerPurchase', num: true, fmt: fMoney }] : []),
      { key: 'convRate', label: 'Conv. rate', tip: 'ads.colConvRate', num: true, fmt: (v) => fPct(v, 2) },
      { key: 'trackedSessions', label: 'On tracked pages', tip: 'ads.colTracked', num: true, fmt: fInt },
      { key: 'topPages', label: 'Top landing pages', tip: 'ads.colTopPages', nosort: true, html: adsPagesHtml },
    ];
    return sortableTable({ caption: '<span class="sr-only">Google Ads campaigns</span>', rows: a.campaigns, sortKey: cost ? 'cost' : 'sessions', columns: cols, limit: 15 });
  }

  async function viewOverview() {
    // "What changed" always compares the last 28 days with the 28 days before, whatever range the page shows.
    const M = { range: '28d' };
    const monthly = state.range === '28d';
    const [ov, ad, tr, mOv, mAd] = await Promise.all([api('/api/overview'), api('/api/ads').catch((e) => ({ error: e.message })), api('/api/trend').catch((e) => ({ error: e.message })),
      monthly ? null : api('/api/overview', M).catch(() => null), monthly ? null : api('/api/ads', M).catch((e) => ({ error: e.message }))]);
    if (ov.ga4) currency = ov.ga4.currency || 'USD';
    setUpdated(ov.sources);
    const pages = ov.pages;
    let html = `<h1>Overview</h1><p class="sub">${rangeLabel(ov.range)}</p>${sourceChips(ov.sources)}`;
    ov.notes.forEach((n) => { html += `<p class="sub">ⓘ ${esc(n)}</p>`; });
    html += monthly ? summaryHtml(ov, ad) : summaryHtml(mOv, mAd);
    html += '<div class="grid kpis">';
    if (ov.gsc) {
      const c = totalsGsc(ov, 'current'), p = totalsGsc(ov, 'previous');
      html += kpi('Clicks', fInt(c.clicks), deltaHtml(c.clicks, p.clicks), 'Search Console', 'kpi.clicks') + kpi('Impressions', fInt(c.impressions), deltaHtml(c.impressions, p.impressions), 'Search Console', 'kpi.impressions')
        + kpi('CTR', fPct(c.ctr, 2), deltaHtml(c.ctr, p.ctr), 'Search Console', 'kpi.ctr') + kpi('Avg position', fPos(c.position), deltaHtml(c.position, p.position, { invert: true, abs: true }), 'Search Console · lower is better', 'kpi.position');
    }
    if (ov.ga4) {
      const c = totalsGa(ov, 'current'), p = totalsGa(ov, 'previous');
      html += kpi('Sessions', fInt(c.sessions), deltaHtml(c.sessions, p.sessions), 'GA4 · as landing page', 'kpi.sessions') + kpi('Revenue', fMoney(c.totalRevenue), deltaHtml(c.totalRevenue, p.totalRevenue), 'GA4 · sessions starting here', 'kpi.revenue');
      if (ov.ga4.purchasesAvailable) {
        const cr = c.sessions ? c.purchases / c.sessions : null, pr = p.sessions ? p.purchases / p.sessions : null;
        html += kpi('Purchases', fInt(c.purchases), deltaHtml(c.purchases, p.purchases), 'GA4 · sessions starting here', 'kpi.purchases')
          + kpi('Conv. rate', fPct(cr, 2), cr == null || pr == null ? deltaHtml(null, null) : deltaHtml(cr * 100, pr * 100, { abs: true, unit: ' pts' }), 'GA4 · purchases ÷ sessions', 'kpi.convRate');
      }
    }
    html += '</div>';
    html += trendHtml(tr);
    if (ov.ga4) html += `<section class="card page-rev-card">${h2('Revenue & conversion per landing page', 'charts.pageRevenue')}<p class="sub">GA4 · sessions that started on each page · click a header to sort${ov.ga4.purchasesAvailable ? '' : ' · purchases unavailable this time (“—”)'}</p><div id="pageRev"></div></section>`;
    html += adsSection(ad, ov.sources.ga4);
    const pend = pendingCard(ov.sources.gsc) + pendingCard(ov.sources.ga4);
    if (pend) html += `<div class="grid charts">${pend}</div>`;
    html += '<div class="grid charts wide-right">';
    html += `<section class="card pie-card">${h2(`Visits by channel – all ${pages.length} pages`, 'charts.visitsByChannel')}${ov.ga4 ? `<p class="sub pie-sub">GA4 sessions that started on these pages · <span data-pie-total></span></p>${pieBox('cPie', `Pie chart of GA4 sessions by channel across all ${pages.length} landing pages`)}` : ga4PendingNote(ov.sources.ga4)}${gscCompare(ov.ga4 ? Object.values(ov.ga4.pages).reduce((n, p) => n + (Number((p.channels || {})['Organic Search']) || 0), 0) : null, ov.gsc ? totalsGsc(ov, 'current').clicks : null)}</section>`;
    if (ov.ga4) html += `
      <section class="card">${h2('Channels per page (sessions) + Google clicks', 'charts.channelsPerPage')}<p class="sub stack-sub">Bars: GA4 sessions by channel · number after each bar: Google clicks (Search Console)${ov.gsc ? '' : ' — pending'}</p><div class="chart-box tall"><canvas id="cStack" role="img" aria-label="Stacked bar chart of GA4 sessions by channel for each landing page, with each page's Search Console clicks written after its bar"></canvas></div>${stackClicksList(pages, ov)}</section>`;
    if (ov.gsc) html += `<section class="card" style="grid-column:1/-1">${h2('Search clicks vs impressions per page', 'charts.clicksVsImpressions')}<div class="chart-box"><canvas id="cCI" role="img" aria-label="Bar chart of Search Console clicks and impressions for each landing page"></canvas></div></section>`;
    html += '</div>';
    const adsData = ad && ad.ads && ad.ads.mode !== 'none' ? ad.ads : null;
    if (adsData) html += `<section class="card ads-table-card">${h2(adsData.mode === 'ads' ? 'Google Ads campaigns' : 'Paid Google campaigns (UTM)', 'ads.table')}<p class="sub">${adsData.mode === 'ads' ? `GA4 · Google Ads · ${esc(adsData.scope)}` : 'GA4 · paid Google channels · cost columns need the Google Ads link'} Click a column header to sort.</p><div id="adsTable"></div></section>`;
    html += `${h2('Pages', 'charts.pages')}<div class="grid page-list">`;
    for (const p of pages) {
      const g = ov.gsc && ov.gsc.pages[p.key], a = ov.ga4 && ov.ga4.pages[p.key];
      html += `<article class="card page-card"><a href="#/page/${p.key}">${esc(p.label)}</a><div class="muted" style="font-size:12px;word-break:break-all">${esc(p.path)}</div>
        <div class="mini"><span>Clicks<b>${g ? fInt(g.current.clicks) : '—'}</b></span><span>Position<b>${g ? fPos(g.current.position) : '—'}</b></span><span>Sessions<b>${a ? fInt(a.current.sessions) : '—'}</b></span></div>
        ${g && g.quickWins ? `<div style="margin-top:8px"><span class="badge qw">${g.quickWins} quick-win quer${g.quickWins === 1 ? 'y' : 'ies'}</span></div>` : ''}</article>`;
    }
    html += '</div>';
    main.innerHTML = html;
    if (adsData) $('#adsTable').appendChild(adsTable(adsData));
    if (ov.ga4) $('#pageRev').appendChild(pageRevenueTable(ov));
    wireTrend(tr);
    const short = (l) => (l.length > 22 ? l.slice(0, 21) + '…' : l);
    if (ov.ga4) {
      const totals = {};
      for (const p of Object.values(ov.ga4.pages)) for (const [ch, n] of Object.entries(p.channels)) totals[ch] = (totals[ch] || 0) + n;
      const chs = Object.keys(totals).sort((a, b) => totals[b] - totals[a]);
      channelPie('cPie', totals);
      channelStack(pages, ov, chs, short);
    }
    if (ov.gsc) {
      chart($('#cCI'), { type: 'bar', data: { labels: pages.map((p) => short(p.label)), datasets: [
        { label: 'Clicks', data: pages.map((p) => ov.gsc.pages[p.key].current.clicks), backgroundColor: '#2b2724', yAxisID: 'y' },
        { label: 'Impressions', data: pages.map((p) => ov.gsc.pages[p.key].current.impressions), backgroundColor: '#c9b08c', yAxisID: 'y1' }] },
        options: { scales: { y: { title: { display: true, text: 'Clicks' }, beginAtZero: true }, y1: { position: 'right', title: { display: true, text: 'Impressions' }, grid: { drawOnChartArea: false }, beginAtZero: true } } } });
    }
  }

  // "Channels per page": stacked GA4 sessions per channel, plus each page's Search Console clicks
  // written after the bar end (clicks ~0–300 vs sessions ~0–10,000, so a second bar would be invisible).
  const pageClicks = (ov, key) => (ov.gsc && ov.gsc.pages[key] ? Number(ov.gsc.pages[key].current.clicks) || 0 : null);
  const pageSessions = (ov, key) => Object.values((ov.ga4.pages[key] || {}).channels || {}).reduce((n, v) => n + (Number(v) || 0), 0);
  const clicksText = (n) => `${n == null ? '—' : fInt(n)} Google click${n === 1 ? '' : 's'}`;
  function stackClicksList(pages, ov) {
    return `<ul class="sr-only" data-stack-clicks>${pages.map((p) => `<li data-page="${esc(p.key)}">${esc(p.label)}: ${fInt(pageSessions(ov, p.key))} sessions (GA4) · <span data-clicks>${clicksText(pageClicks(ov, p.key))}</span> (Search Console)</li>`).join('')}</ul>`;
  }
  const clickLabels = {
    id: 'clickLabels',
    afterDatasetsDraw(c, args, opts) {
      const { ctx, scales: { x, y } } = c;
      ctx.save();
      ctx.font = `600 11px ${Chart.defaults.font.family}`; ctx.fillStyle = '#2b2724'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      opts.clicks.forEach((n, i) => {
        let end = 0;
        c.data.datasets.forEach((d, di) => { if (c.isDatasetVisible(di)) end += Number(d.data[i]) || 0; });
        ctx.fillText(clicksText(n), x.getPixelForValue(end) + 6, y.getPixelForValue(i));
      });
      ctx.restore();
    },
  };
  function channelStack(pages, ov, chs, short) {
    const clicks = pages.map((p) => pageClicks(ov, p.key));
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = `600 11px ${getComputedStyle(document.body).fontFamily}`;
    const pad = Math.ceil(Math.max(...clicks.map((n) => ctx.measureText(clicksText(n)).width), 0)) + 14;
    return chart($('#cStack'), { type: 'bar', plugins: [clickLabels],
      data: { labels: pages.map((p) => short(p.label)), datasets: chs.map((c) => ({ label: c, data: pages.map((p) => Number(ov.ga4.pages[p.key].channels[c]) || 0), backgroundColor: CH.colorFor(c) })) },
      options: { indexAxis: 'y', layout: { padding: { right: pad } }, interaction: { mode: 'index', axis: 'y', intersect: false },
        scales: { x: { stacked: true }, y: { stacked: true } },
        plugins: { clickLabels: { clicks }, legend: { position: 'bottom', labels: { boxWidth: 12 } },
          tooltip: { filter: (it) => it.raw > 0, callbacks: {
            title: (items) => (items.length ? pages[items[0].dataIndex].label : ''),
            label: (it) => ` ${it.dataset.label}: ${fInt(it.raw)}`,
            footer: (items) => (items.length ? [`Total sessions: ${fInt(pageSessions(ov, pages[items[0].dataIndex].key))}`, `Search Console clicks: ${clicks[items[0].dataIndex] == null ? '—' : fInt(clicks[items[0].dataIndex])}`] : []),
          } } } } });
  }

  let merchantCache = null;
  async function merchantData() {
    const key = qs();
    if (merchantCache && merchantCache.key === key) return merchantCache.data;
    const data = await api('/api/merchant');
    merchantCache = { key: qs(), data };
    return data;
  }

  function productTable(products, caption, showPages) {
    const pages = (state.meta && state.meta.pages) || [];
    const label = (k) => (pages.find((p) => p.key === k) || {}).label || k;
    const cols = [
      { key: 'title', label: 'Product', tip: 'products.title', html: (r) => `${r.link ? `<a href="${esc(r.link)}" target="_blank" rel="noopener">${esc(r.title)}</a>` : esc(r.title)}<div class="muted" style="font-size:11.5px">${esc(r.offerId)}${r.price ? ' · ' + esc(r.price) : ''}</div>` },
      { key: 'status', label: 'Status', tip: 'products.status', html: (r) => `<span class="badge ${esc(r.status)}">${esc(r.status)}</span>` },
      { key: 'availability', label: 'Availability', tip: 'products.availability', fmt: (v) => v || '—' },
      { key: 'clicks', label: 'Clicks', tip: 'products.clicks', num: true, fmt: fInt }, { key: 'impressions', label: 'Impressions', tip: 'products.impressions', num: true, fmt: fInt },
      { key: 'ctr', label: 'CTR', tip: 'products.ctr', num: true, fmt: (v) => fPct(v, 2) },
      { key: 'issues', label: 'Issues', tip: 'products.issues', sort: (r) => r.issues.length, html: (r) => r.issues.length ? r.issues.map((i) => `<div><span class="badge ${i.severity === 'disapproved' ? 'Disapproved' : i.severity === 'demoted' ? 'Limited' : ''}">${esc(i.severity)}</span> ${esc(i.description)}</div>`).join('') : '<span class="muted">none</span>' },
    ];
    if (showPages) cols.splice(2, 0, { key: 'pages', label: 'Landing page', tip: 'products.pages', sort: (r) => r.pages.join(), html: (r) => r.pages.map((k) => esc(label(k))).join('<br>') });
    return sortableTable({ caption, columns: cols, rows: products, sortKey: 'clicks', limit: 25 });
  }

  async function viewPage(key) {
    const pages = state.meta.pages;
    if (!key || !pages.find((p) => p.key === key)) key = pages[0].key;
    const [d, mc] = await Promise.all([api(`/api/page/${encodeURIComponent(key)}`), merchantData().catch(() => null)]);
    currency = d.currency || currency;
    setUpdated(d.sources);
    const g = d.gscTotals, a = d.ga4Totals;
    let html = `<div class="row"><div><h1>${esc(d.page.label)}</h1><p class="sub" style="margin:0"><a href="${esc(d.page.url)}" target="_blank" rel="noopener">${esc(d.page.url)}</a></p></div>
      <div><label for="pagePick" class="sr-only">Choose a landing page</label><select id="pagePick" class="btn">${pages.map((p) => `<option value="${p.key}" ${p.key === key ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select></div></div>
      <p class="sub">${rangeLabel(d.range)}</p>${sourceChips(d.sources)}<div class="grid kpis">`;
    if (d.gsc && g) html += kpi('Clicks', fInt(g.current.clicks), deltaHtml(g.current.clicks, g.previous.clicks), 'Search Console', 'kpi.clicks') + kpi('Impressions', fInt(g.current.impressions), deltaHtml(g.current.impressions, g.previous.impressions), 'Search Console', 'kpi.impressions')
      + kpi('CTR', fPct(g.current.ctr, 2), deltaHtml(g.current.ctr, g.previous.ctr), 'Search Console', 'kpi.ctr') + kpi('Avg position', fPos(g.current.position), deltaHtml(g.current.position, g.previous.position, { invert: true, abs: true }), 'lower is better', 'kpi.position');
    if (d.ga4 && a) html += kpi('Sessions', fInt(a.current.sessions), deltaHtml(a.current.sessions, a.previous.sessions), 'GA4', 'kpi.sessions') + kpi('Engagement rate', fPct(a.current.engagementRate), deltaHtml(a.current.engagementRate, a.previous.engagementRate), 'GA4', 'kpi.engagementRate')
      + kpi('Avg engagement time', fSec(a.current.avgEngagementTime), deltaHtml(a.current.avgEngagementTime, a.previous.avgEngagementTime), 'GA4 · per session', 'kpi.avgEngagementTime')
      + kpi('Revenue', fMoney(a.current.totalRevenue), deltaHtml(a.current.totalRevenue, a.previous.totalRevenue), 'GA4', 'kpi.revenue')
      + (a.current.purchases == null ? '' : kpi('Purchases', fInt(a.current.purchases), deltaHtml(a.current.purchases, a.previous.purchases), 'GA4 · sessions starting here', 'kpi.purchases')
        + kpi('Conv. rate', fPct(a.current.convRate, 2), a.current.convRate == null || a.previous.convRate == null ? deltaHtml(null, null) : deltaHtml(a.current.convRate * 100, a.previous.convRate * 100, { abs: true, unit: ' pts' }), 'GA4 · purchases ÷ sessions', 'kpi.convRate'))
      + kpi('Revenue / session', fMoney(a.current.revenuePerSession), deltaHtml(a.current.revenuePerSession, a.previous.revenuePerSession), 'GA4 · revenue ÷ sessions', 'kpi.revenuePerSession');
    const pend = (d.gsc ? '' : pendingCard(d.sources.gsc)) + (d.ga4 ? '' : pendingCard(d.sources.ga4));
    html += `</div>${pend ? `<div class="grid charts">${pend}</div>` : ''}<div class="grid charts">`;
    if (d.gsc) html += `<section class="card" style="grid-column:1/-1">${h2('Search trend (by day)', 'charts.searchTrend')}<div class="chart-box"><canvas id="cTrend" role="img" aria-label="Line chart of daily Search Console clicks and impressions for this page"></canvas></div></section>`;
    if (d.ga4) html += `<section class="card">${h2('Sessions by day', 'charts.sessionsByDay')}<div class="chart-box"><canvas id="cSess" role="img" aria-label="Line chart of daily GA4 sessions landing on this page"></canvas></div></section>
      <section class="card pie-card">${h2('Visits by channel – this page', 'charts.pageVisitsByChannel')}<p class="sub pie-sub">GA4 sessions that started on this page · <span data-pie-total></span></p>${pieBox('cCh', 'Pie chart of GA4 sessions by channel for this page')}${gscCompare(((d.ga4.channels || []).find((c) => c.channel === 'Organic Search') || { sessions: 0 }).sessions, d.gsc && g ? g.current.clicks : null)}</section>`;
    else html += `<section class="card pie-card">${h2('Visits by channel – this page', 'charts.pageVisitsByChannel')}${ga4PendingNote(d.sources.ga4)}${gscCompare(null, d.gsc && g ? g.current.clicks : null)}</section>`;
    html += '</div>';
    html += '<div id="tables"></div>';
    main.innerHTML = html;
    $('#pagePick').addEventListener('change', (e) => { location.hash = `#/page/${e.target.value}`; });
    const tables = $('#tables');
    if (d.gsc) {
      const days = d.gsc.daily;
      chart($('#cTrend'), { type: 'line', data: { labels: days.map((x) => x.date), datasets: [
        { label: 'Clicks', data: days.map((x) => x.clicks), borderColor: '#2b2724', backgroundColor: '#2b2724', yAxisID: 'y', tension: .25, pointRadius: 0, borderWidth: 2 },
        { label: 'Impressions', data: days.map((x) => x.impressions), borderColor: '#c9a46c', backgroundColor: '#c9a46c', yAxisID: 'y1', tension: .25, pointRadius: 0, borderWidth: 2 }] },
        options: { interaction: { mode: 'index', intersect: false }, scales: { x: { ticks: { maxTicksLimit: 8 } }, y: { beginAtZero: true, title: { display: true, text: 'Clicks' } }, y1: { position: 'right', beginAtZero: true, grid: { drawOnChartArea: false }, title: { display: true, text: 'Impressions' } } } } });
      const sec = document.createElement('section');
      sec.className = 'card'; sec.style.marginBottom = '16px';
      const qw = d.gsc.queries.filter((q) => q.quickWin).length;
      sec.innerHTML = `<div class="row">${h2('Top search queries', 'charts.queries', 'margin:0')}<label class="toggle"><input type="checkbox" id="qwOnly"> Show quick wins only (positions 4–20) · ${qw}</label></div>
        <p class="sub">Highlighted rows are <span class="badge qw">quick wins</span>: ranking 4–20, where small improvements can move them onto page 1 / top 3.</p><div id="qt"></div>`;
      tables.appendChild(sec);
      const draw = () => {
        const only = $('#qwOnly').checked;
        const rows = d.gsc.queries.filter((q) => !only || q.quickWin);
        const t = sortableTable({ caption: `<span class="sr-only">Search queries for ${esc(d.page.label)}</span>`, rows, sortKey: 'impressions', rowClass: (r) => (r.quickWin ? 'qw' : ''), columns: [
          { key: 'query', label: 'Query', tip: 'queries.query', html: (r) => `${esc(r.query)} ${r.quickWin ? '<span class="badge qw">quick win</span>' : ''}` },
          { key: 'position', label: 'Position', tip: 'queries.position', num: true, fmt: fPos },
          { key: 'prevPosition', label: 'Prev. position', tip: 'queries.prevPosition', num: true, fmt: fPos },
          { key: 'positionChange', label: 'Δ pos.', tip: 'queries.positionChange', num: true, sort: (r) => (r.prevPosition == null ? null : r.position - r.prevPosition), html: (r) => (r.prevPosition == null ? '—' : deltaHtml(r.position, r.prevPosition, { invert: true, abs: true })) },
          { key: 'impressions', label: 'Impressions', tip: 'queries.impressions', num: true, fmt: fInt },
          { key: 'clicks', label: 'Clicks', tip: 'queries.clicks', num: true, fmt: fInt },
          { key: 'ctr', label: 'CTR', tip: 'queries.ctr', num: true, fmt: (v) => fPct(v, 2) }] });
        const holder = $('#qt'); holder.innerHTML = ''; holder.appendChild(t);
      };
      $('#qwOnly').addEventListener('change', draw); draw();
    }
    if (d.ga4) {
      const days = d.ga4.daily;
      chart($('#cSess'), { type: 'line', data: { labels: days.map((x) => x.date), datasets: [{ label: 'Sessions', data: days.map((x) => x.sessions), borderColor: '#8c6b45', backgroundColor: 'rgba(140,107,69,.12)', fill: true, tension: .25, pointRadius: 0, borderWidth: 2 }] },
        options: { plugins: { legend: { display: false } }, interaction: { mode: 'index', intersect: false }, scales: { x: { ticks: { maxTicksLimit: 8 } }, y: { beginAtZero: true } } } });
      channelPie('cCh', d.ga4.channels);
      const sec = document.createElement('section');
      sec.className = 'card'; sec.style.marginBottom = '16px';
      sec.innerHTML = h2('Channels for this landing page (GA4)', 'charts.channelTable');
      sec.appendChild(sortableTable({ rows: d.ga4.channels.map((c) => ({ ...c, engagementRate: c.sessions ? c.engagedSessions / c.sessions : null, change: change(c.sessions, c.prevSessions) })), sortKey: 'sessions', columns: [
        { key: 'channel', label: 'Channel', tip: 'channels.channel', html: (r) => `<span class="ch-dot" style="background:${CH.colorFor(r.channel)}" aria-hidden="true"></span>${esc(r.channel)}` }, { key: 'sessions', label: 'Sessions', tip: 'channels.sessions', num: true, fmt: fInt },
        { key: 'change', label: 'vs prev.', tip: 'channels.change', num: true, html: (r) => deltaHtml(r.sessions, r.prevSessions) },
        { key: 'engagementRate', label: 'Engagement rate', tip: 'channels.engagementRate', num: true, fmt: (v) => fPct(v) },
        { key: 'revenue', label: 'Revenue', tip: 'channels.revenue', num: true, fmt: fMoney }] }));
      tables.appendChild(sec);
    }
    const ms = document.createElement('section');
    ms.className = 'card';
    if (mc && mc.products) {
      const list = mc.products.filter((p) => p.pages.includes(key));
      ms.innerHTML = `${h2('Merchant Center products on this page', 'charts.pageProducts')}${mc.sources.merchantPerf.ok ? '' : pendingCard(mc.sources.merchantPerf)}`;
      if (list.length) ms.appendChild(productTable(list, '', false)); else ms.insertAdjacentHTML('beforeend', '<p class="muted">No Merchant Center products are mapped to this page (edit config/pages.json to add rules).</p>');
    } else if (mc) ms.innerHTML = `${h2('Merchant Center products on this page', 'charts.pageProducts')}${pendingCard(mc.sources.merchant)}`;
    tables.appendChild(ms);
    wireRegistration(main);
  }

  async function viewMerchant() {
    const mc = await merchantData();
    setUpdated(mc.sources);
    let html = `<h1>Merchant Center</h1><p class="sub">Products linked from the landing pages · performance ${rangeLabel(mc.range)}</p>${sourceChips(mc.sources)}`;
    if (!mc.products) { main.innerHTML = html + pendingCard(mc.sources.merchant); wireRegistration(main); return; }
    const c = mc.countsFocused, all = mc.countsAll;
    html += `<div class="grid kpis">${kpi('Products on pages', fInt(c.total), '', `of ${fInt(all.total)} in the feed`, 'kpi.mcTotal')}${kpi('Approved', fInt(c.Approved), '', `feed-wide: ${fInt(all.Approved)}`, 'kpi.mcApproved')}${kpi('Limited', fInt(c.Limited), '', `feed-wide: ${fInt(all.Limited)}`, 'kpi.mcLimited')}${kpi('Disapproved', fInt(c.Disapproved), '', `feed-wide: ${fInt(all.Disapproved)}`, 'kpi.mcDisapproved')}${kpi('Pending', fInt(c.Pending), '', `feed-wide: ${fInt(all.Pending)}`, 'kpi.mcPending')}${kpi('Out of stock', fInt(c.outOfStock), '', `feed-wide: ${fInt(all.outOfStock)}`, 'kpi.mcOutOfStock')}</div>`;
    if (!mc.sources.merchantPerf.ok) html += pendingCard(mc.sources.merchantPerf);
    html += `<div class="grid charts"><section class="card">${h2('Status of products on these pages', 'charts.mcStatus')}<div class="chart-box"><canvas id="cSt" role="img" aria-label="Doughnut chart of product statuses"></canvas></div></section>
      <section class="card">${h2('Merchant clicks by landing page', 'charts.mcClicksByPage')}<div class="chart-box"><canvas id="cMp" role="img" aria-label="Bar chart of Merchant Center clicks for products on each landing page"></canvas></div></section></div>
      <section class="card" style="margin-bottom:16px">${h2('Issues on these products', 'charts.mcIssues')}<div id="iss"></div></section>
      <section class="card"><div class="row">${h2('Products', 'charts.mcProducts', 'margin:0')}<span><label for="mcPage">Landing page </label><select id="mcPage" class="btn"><option value="">All pages</option>${state.meta.pages.map((p) => `<option value="${p.key}">${esc(p.label)}</option>`).join('')}</select></span></div><div id="prods"></div></section>`;
    main.innerHTML = html;
    const sts = ['Approved', 'Limited', 'Disapproved', 'Pending', 'Not eligible'];
    chart($('#cSt'), { type: 'doughnut', data: { labels: sts, datasets: [{ data: sts.map((s) => c[s]), backgroundColor: ['#24693f', '#d9a441', '#a8231b', '#9aa5ad', '#d6cfc6'] }] }, options: { cutout: '58%', plugins: { legend: { position: 'right' } } } });
    const pages = state.meta.pages;
    chart($('#cMp'), { type: 'bar', data: { labels: pages.map((p) => (p.label.length > 22 ? p.label.slice(0, 21) + '…' : p.label)), datasets: [
      { label: 'Clicks', data: pages.map((p) => mc.pages[p.key].clicks), backgroundColor: '#2b2724', yAxisID: 'y' },
      { label: 'Impressions', data: pages.map((p) => mc.pages[p.key].impressions), backgroundColor: '#c9b08c', yAxisID: 'y1' }] },
      options: { scales: { y: { beginAtZero: true, title: { display: true, text: 'Clicks' } }, y1: { position: 'right', beginAtZero: true, grid: { drawOnChartArea: false }, title: { display: true, text: 'Impressions' } } } } });
    const label = (k) => (pages.find((p) => p.key === k) || {}).label || k;
    $('#iss').appendChild(sortableTable({ rows: mc.issues, sortKey: 'products', columns: [
      { key: 'severity', label: 'Severity', tip: 'issues.severity', html: (r) => `<span class="badge ${r.severity === 'disapproved' ? 'Disapproved' : r.severity === 'demoted' ? 'Limited' : ''}">${esc(r.severity)}</span>` },
      { key: 'description', label: 'Issue', tip: 'issues.description', html: (r) => `${esc(r.description)}${r.attribute ? ` <span class="muted">(${esc(r.attribute)})</span>` : ''}${r.documentation ? ` · <a href="${esc(r.documentation)}" target="_blank" rel="noopener">help</a>` : ''}` },
      { key: 'products', label: 'Products affected', tip: 'issues.products', num: true, fmt: fInt },
      { key: 'pages', label: 'Pages', tip: 'issues.pages', sort: (r) => r.pages.length, html: (r) => r.pages.map((k) => esc(label(k))).join(', ') }] }));
    const drawProds = () => {
      const k = $('#mcPage').value;
      const h = $('#prods'); h.innerHTML = '';
      h.appendChild(productTable(mc.products.filter((p) => !k || p.pages.includes(k)), '', true));
    };
    $('#mcPage').addEventListener('change', drawProds); drawProds();
  }

  async function viewScorecard() {
    const sc = await api('/api/scorecard');
    currency = sc.currency || currency;
    setUpdated(sc.sources);
    const exp = (f) => `/api/export?${qs({ format: f })}`.replace('&refresh=1', '');
    main.innerHTML = `<div class="row"><div><h1>Scorecard</h1><p class="sub" style="margin:0">${rangeLabel(sc.range)}</p></div>
      <div><a class="btn" href="${exp('csv')}" download>Export CSV</a> <a class="btn primary" href="${exp('xlsx')}" download>Export Excel</a></div></div>
      ${sourceChips(sc.sources)}${Object.values(sc.sources).some((x) => !x.ok) ? `<div class="grid charts">${Object.values(sc.sources).filter((x) => x.api !== 'merchantPerf' || sc.sources.merchant.ok).map(pendingCard).join('')}</div>` : ''}<p class="sub">Click a column header to sort. “—” means the source isn’t available (never estimated).</p><div id="sc"></div>`;
    const d = (k) => ({ html: (r) => (r[k] == null ? '—' : deltaHtml(r[k], r[k + 'Prev'])) });
    $('#sc').appendChild(sortableTable({ caption: '<span class="sr-only">Landing page scorecard</span>', rows: sc.rows, sortKey: 'clicks', columns: [
      { key: 'page', label: 'Page', tip: 'scorecard.page', html: (r) => `<a href="#/page/${r.key}">${esc(r.page)}</a>` },
      { key: 'clicks', label: 'Clicks', tip: 'scorecard.clicks', num: true, fmt: fInt }, { key: 'clicksChange', label: 'Δ', tip: 'scorecard.clicksChange', num: true, ...d('clicks') },
      { key: 'impressions', label: 'Impr.', tip: 'scorecard.impressions', num: true, fmt: fInt }, { key: 'ctr', label: 'CTR', tip: 'scorecard.ctr', num: true, fmt: (v) => fPct(v, 2) },
      { key: 'position', label: 'Pos.', tip: 'scorecard.position', num: true, fmt: fPos },
      { key: 'positionChange', label: 'Δ pos.', tip: 'scorecard.positionChange', num: true, html: (r) => (r.positionChange == null ? '—' : deltaHtml(r.position, r.position - r.positionChange, { invert: true, abs: true })) },
      { key: 'quickWins', label: 'Quick wins', tip: 'scorecard.quickWins', num: true, fmt: fInt },
      { key: 'sessions', label: 'Sessions', tip: 'scorecard.sessions', num: true, fmt: fInt }, { key: 'sessionsChange', label: 'Δ', tip: 'scorecard.sessionsChange', num: true, ...d('sessions') },
      { key: 'organicShare', label: 'Organic %', tip: 'scorecard.organicShare', num: true, fmt: (v) => fPct(v) },
      { key: 'revenue', label: 'Revenue', tip: 'scorecard.revenue', num: true, fmt: fMoney }, { key: 'revenueChange', label: 'Δ', tip: 'scorecard.revenueChange', num: true, ...d('revenue') },
      { key: 'purchases', label: 'Purchases', tip: 'scorecard.purchases', num: true, fmt: fInt },
      { key: 'convRate', label: 'Conv. rate', tip: 'scorecard.convRate', num: true, fmt: (v) => fPct(v, 2) },
      { key: 'revenuePerSession', label: 'Rev. / session', tip: 'scorecard.revenuePerSession', num: true, fmt: fMoney },
      { key: 'mcProducts', label: 'MC products', tip: 'scorecard.mcProducts', num: true, fmt: fInt }, { key: 'mcIssues', label: 'MC limited/disapproved', tip: 'scorecard.mcIssues', num: true, fmt: fInt },
      { key: 'mcClicks', label: 'MC clicks', tip: 'scorecard.mcClicks', num: true, fmt: fInt }] }));
  }

  // ---------- router ----------
  let seq = 0;
  async function route() {
    const [, tab = 'overview', arg] = (location.hash || '#/overview').split('/');
    document.querySelectorAll('nav.tabs a').forEach((a) => (a.dataset.tab === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
    const my = ++seq;
    destroyCharts(); hideTip();
    main.innerHTML = '<div class="grid kpis" aria-busy="true"><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div></div><p class="sr-only" role="status">Loading data…</p>';
    const btn = $('#refresh');
    btn.classList.add('loading'); btn.disabled = true;
    try {
      if (!state.meta) { state.meta = await api('/api/meta'); $('#mock').hidden = !state.meta.mock; }
      if (my !== seq) return;
      if (tab === 'page') await viewPage(arg);
      else if (tab === 'merchant') await viewMerchant();
      else if (tab === 'scorecard') await viewScorecard();
      else await viewOverview();
    } catch (e) {
      if (my === seq) main.innerHTML = `<section class="card errorcard" role="alert"><h3>Something went wrong loading the dashboard</h3><p>${esc(e.message)}</p><button class="btn" type="button" id="retry">Try again</button></section>`;
      const r = $('#retry'); if (r) r.addEventListener('click', route);
    } finally {
      state.fresh = false;
      btn.classList.remove('loading'); btn.disabled = false;
    }
  }

  // ---------- controls ----------
  const sel = $('#range');
  sel.value = state.range === 'custom' ? '90d' : state.range;
  if (state.range === 'custom') state.range = '90d';
  sel.addEventListener('change', () => {
    if (sel.value === 'custom') {
      $('#customRange').classList.add('show');
      const y = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
      $('#end').value = $('#end').value || y; $('#start').value = $('#start').value || new Date(Date.now() - 91 * 864e5).toISOString().slice(0, 10);
      $('#start').focus();
      return;
    }
    $('#customRange').classList.remove('show');
    state.range = sel.value; localStorage.setItem('shp.range', state.range); merchantCache = null; route();
  });
  $('#applyCustom').addEventListener('click', () => {
    const s = $('#start').value, e = $('#end').value;
    if (!s || !e || s > e) { alert('Choose a start date before the end date.'); return; }
    state.range = 'custom'; state.start = s; state.end = e; merchantCache = null; route();
  });
  $('#refresh').addEventListener('click', () => { state.fresh = true; merchantCache = null; route(); });
  window.addEventListener('hashchange', route);
  route();
})();
