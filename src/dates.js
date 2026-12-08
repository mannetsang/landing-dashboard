'use strict';
const TZ = 'America/Toronto';
const DAY = 86400000;
const iso = (d) => d.toISOString().slice(0, 10);
const parse = (s) => new Date(`${s}T00:00:00Z`);
const addDays = (s, n) => iso(new Date(parse(s).getTime() + n * DAY));
const torontoToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / DAY) + 1;

function resolveRange(q = {}) {
  const today = torontoToday();
  const yesterday = addDays(today, -1);
  let key = String(q.range || '90d');
  let start, end = yesterday;
  const valid = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(parse(s));
  if (key === 'custom' && valid(q.start) && valid(q.end) && q.start <= q.end) {
    start = q.start;
    end = q.end > yesterday ? yesterday : q.end;
    const earliest = addDays(yesterday, -480); // Search Console keeps ~16 months
    if (start < earliest) start = earliest;
    if (start > end) start = end;
  } else if (key === '28d') {
    start = addDays(end, -27);
  } else if (key === '12m') {
    const e = parse(end);
    const s = new Date(Date.UTC(e.getUTCFullYear() - 1, e.getUTCMonth(), e.getUTCDate()));
    start = addDays(iso(s), 1);
  } else {
    key = '90d';
    start = addDays(end, -89);
  }
  const days = daysBetween(start, end);
  const prevEnd = addDays(start, -1);
  const prevStart = addDays(prevEnd, -(days - 1));
  return { key, start, end, prevStart, prevEnd, days, id: `${start}_${end}` };
}

module.exports = { resolveRange, addDays, torontoToday, TZ };
