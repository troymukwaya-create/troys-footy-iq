// ─── CDN CACHE ──────────────────────────────────────────────────────
// Vercel's CDN answers repeat visits from its own copy, so most page views
// never reach the function or wake the database. If the function fails, the CDN
// may keep serving its last good copy for a day.

const MAX_AGE = 1800;

/** Mark a public answer as reusable for this many seconds. Never use it for anything personal. */
export function cacheFor(res, seconds) {
  return res.set('Cache-Control', `public, max-age=0, s-maxage=${Math.round(seconds)}, stale-while-revalidate=60, stale-if-error=86400`);
}

/** How long an answer holding these matches stays right: a minute during play, else until the next kickoff. */
export function freshFor(matches) {
  const now = Date.now();
  const open = matches.filter(m => m.status !== 'FINISHED');
  if (open.some(m => m.status !== 'SCHEDULED' || m.date <= now)) return 60;
  return Math.max(1, Math.min(MAX_AGE, ...open.map(m => (m.date - now) / 1000)));
}
