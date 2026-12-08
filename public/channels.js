/* GA4 channel colours + pie grouping, shared by every channel chart (and tested in test/smoke.js). */
(function (root) {
  'use strict';
  // One fixed colour per GA4 default channel group, so a channel looks the same in every chart.
  const CHANNEL_COLORS = {
    'Organic Search': '#2e8b57', 'Paid Search': '#2f6fb3', Direct: '#8a8f96', Referral: '#e07b29',
    'Organic Social': '#8a5cc2', 'Paid Social': '#c25c9e', Email: '#1f9a9a', 'Cross-network': '#c9a227',
    'Organic Shopping': '#7fb069', 'Paid Shopping': '#5fa8d3', 'Organic Video': '#b5523b', 'Paid Video': '#d98c7a',
    Display: '#6b7fd7', Affiliates: '#a3784f', SMS: '#4fb3a9', 'Mobile Push Notifications': '#9c9c4a',
    'Paid Other': '#7a8ca3', Unassigned: '#c4bdb4', '(other)': '#c4bdb4', Other: '#d6cfc6',
  };
  const SPARE = ['#5b7c8d', '#b56b5c', '#4f6d5a', '#d9a441', '#6e6259', '#9aa5ad'];
  function colorFor(ch) {
    if (CHANNEL_COLORS[ch]) return CHANNEL_COLORS[ch];
    let h = 0; for (const c of String(ch)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return SPARE[h % SPARE.length];
  }
  // counts: { channel: sessions } or [{ channel, sessions }]. Slices under minShare go into "Other".
  function pieData(counts, minShare = 0.02) {
    const list = (Array.isArray(counts) ? counts.map((c) => [c.channel, c.sessions]) : Object.entries(counts || {}))
      .map(([ch, n]) => [ch || '(other)', Number(n) || 0]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
    const total = list.reduce((s, [, n]) => s + n, 0);
    const big = [], small = [];
    for (const [ch, n] of list) ((total && n / total < minShare) ? small : big).push({ channel: ch, sessions: n, share: total ? n / total : 0 });
    const slices = big.map((x) => ({ ...x, members: [x] }));
    if (small.length === 1) slices.push({ ...small[0], members: small }); // a single tiny slice keeps its own name
    else if (small.length) {
      const n = small.reduce((s, x) => s + x.sessions, 0);
      slices.push({ channel: 'Other', sessions: n, share: n / total, members: small });
    }
    return { total, slices, labels: slices.map((s) => s.channel), values: slices.map((s) => s.sessions), colors: slices.map((s) => colorFor(s.channel)) };
  }
  const api = { CHANNEL_COLORS, colorFor, pieData };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.SHP_CHANNELS = api;
})(typeof window !== 'undefined' ? window : this);
