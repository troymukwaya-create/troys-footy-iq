// ─── SITE STATS ─────────────────────────────────────────────────────
// Who visits and what they open, for the admin pages. Counted from site_events,
// which routes/track.js fills. Every function takes { days, tz, own }: how far
// back, where the reader lives, and the owner's own devices, which don't count.

import { query } from '../db/index.js';

const DAY = 86400000;

/** What the site records. The database also holds older kinds, which nothing reads any more. */
export const EVENTS = [
  '$pageview',
  'parlay_add_pick',
  'share_clicked',
  'slip_link_opened',
  'prediction_viewed', // a match opened, from tabs still open since before 26 December 2026
];

// Visits from $1 up to $2, without the devices in $3. Until 26 December 2026 a match
// opened was a 'prediction_viewed' event; now every page sends its own address.
const SEEN = `
  WITH seen AS (
    SELECT *, event_name IN ('$pageview', 'prediction_viewed') AS is_page,
      CASE WHEN event_name = 'prediction_viewed' THEN props->>'fixture_id'
           WHEN event_name = '$pageview' AND path LIKE '/?match=%' THEN substr(path, 9) END AS match_id
    FROM site_events
    WHERE created_at >= $1::timestamptz AND created_at < $2::timestamptz
      AND event_name IN ('${EVENTS.join("', '")}')
      AND synthetic = false AND path NOT LIKE '/admin%' AND visitor_id <> ALL($3::text[])
  )`;

const TOTALS = `${SEEN}
  SELECT COUNT(DISTINCT visitor_id)::int AS visitors, COUNT(DISTINCT session_id)::int AS visits,
         COUNT(*) FILTER (WHERE is_page)::int AS pages, COUNT(match_id)::int AS matches
  FROM seen`;

const rowsOf = async (...args) => (await query(...args)).rows;

/** Hours for one day, calendar days for more, today included. */
const unitOf = (days) => (days === 1 ? 'hour' : 'day');

async function startOf({ days, tz }) {
  const [{ since }] = await rowsOf(
    `SELECT (date_trunc($1, NOW() AT TIME ZONE $2) - make_interval(days => $3, hours => $4)) AT TIME ZONE $2 AS since`,
    [unitOf(days), tz, days === 1 ? 0 : days - 1, days === 1 ? 23 : 0]);
  return since;
}

const SITES = {
  LinkedIn: /linkedin|lnkd\.in/, Google: /(^|\.)google\./, WhatsApp: /whatsapp/, Instagram: /instagram/, Facebook: /facebook|(^|\.)fb\./,
  X: /^t\.co$|(^|\.)(twitter|x)\.com$|^com\.twitter/, Reddit: /reddit/, GitHub: /(^|\.)github\.com$/, Bing: /(^|\.)bing\.com$/, YouTube: /youtube/, TikTok: /tiktok/,
};
const OURS = /(^|\.)oddyessa\.com$|\.vercel\.app$|^localhost$/;

/** The site or app a visit came from. null: the address was typed or saved, or the app didn't say. */
export function sourceOf(referrer) {
  const host = /^[a-z-]+:\/\/([^/?#:]+)/i.exec(referrer || '')?.[1].toLowerCase().replace(/^www\./, '');
  if (!host || OURS.test(host)) return null;
  return Object.keys(SITES).find((name) => SITES[name].test(host)) || host;
}

/** The period in numbers, against the same length of time before it, with one row per day (or hour) and the matches opened most. */
export async function visitorSummary(asked) {
  const { days, tz, own } = asked;
  const since = await startOf(asked), now = [since, 'infinity', own];
  const [[total], [before], [{ active }], perSlot, matches] = await Promise.all([
    rowsOf(TOTALS, now),
    rowsOf(TOTALS, [new Date(since - days * DAY), new Date(Date.now() - days * DAY), own]),
    rowsOf(`${SEEN} SELECT COUNT(DISTINCT visitor_id)::int AS active FROM seen`, [new Date(Date.now() - 5 * 60000), 'infinity', own]),
    rowsOf(`${SEEN}
      SELECT to_char(slot, 'YYYY-MM-DD"T"HH24:MI') AS at, COUNT(DISTINCT visitor_id)::int AS visitors,
             COUNT(DISTINCT session_id)::int AS visits, COUNT(*) FILTER (WHERE is_page)::int AS pages
      FROM generate_series(date_trunc($4, $1::timestamptz AT TIME ZONE $5), date_trunc($4, NOW() AT TIME ZONE $5), ('1 ' || $4)::interval) AS slot
      LEFT JOIN seen ON date_trunc($4, created_at AT TIME ZONE $5) = slot
      GROUP BY slot ORDER BY slot`, [...now, unitOf(days), tz]),
    rowsOf(`${SEEN}
      SELECT f.external_id AS id, h.short_name AS home, a.short_name AS away, h.logo_url AS "homeCrest", a.logo_url AS "awayCrest",
             l.code AS league, f.match_date AS date, COUNT(*)::int AS opened
      FROM seen JOIN fixtures f ON f.external_id = match_id JOIN leagues l ON l.id = f.league_id
      JOIN teams h ON h.id = f.home_team_id JOIN teams a ON a.id = f.away_team_id
      GROUP BY f.id, l.id, h.id, a.id ORDER BY opened DESC, f.match_date, f.id LIMIT 8`, now),
  ]);
  return { now: total, before, active, days: perSlot, matches };
}

/** The same period in detail: what people open, where they come from, and the latest visitors. */
export async function visitorDetails(asked) {
  const now = [await startOf(asked), 'infinity', asked.own];
  const by = (column) => rowsOf(`${SEEN} SELECT ${column} AS name, COUNT(DISTINCT visitor_id)::int AS visitors FROM seen GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 10`, now);
  const [[{ returning }], pages, leagues, slips, referrers, countries, devices, browsers, people] = await Promise.all([
    rowsOf(`${SEEN}
      SELECT COUNT(*)::int AS returning FROM (
        SELECT 1 FROM site_events e WHERE synthetic = false AND visitor_id IN (SELECT visitor_id FROM seen)
        GROUP BY visitor_id HAVING MIN(created_at AT TIME ZONE $4)::date < MAX(created_at AT TIME ZONE $4)::date) people`, [...now, asked.tz]),
    rowsOf(`${SEEN}
      SELECT CASE WHEN match_id IS NOT NULL THEN '/match' ELSE regexp_replace(path, '^/\\?(team|league)=.*', '/\\1') END AS name, COUNT(*)::int AS opened
      FROM seen WHERE is_page GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 10`, now),
    rowsOf(`${SEEN}
      SELECT l.code AS name, COUNT(*)::int AS opened
      FROM seen LEFT JOIN fixtures f ON f.external_id = match_id
      JOIN leagues l ON l.id = f.league_id OR (is_page AND path LIKE '/?league=%' AND l.code = substr(path, 10))
      GROUP BY 1 ORDER BY 2 DESC, 1`, now),
    rowsOf(`${SEEN} SELECT event_name AS name, COUNT(*)::int AS times FROM seen WHERE NOT is_page GROUP BY 1 ORDER BY 2 DESC, 1`, now),
    rowsOf(`${SEEN}
      SELECT referrer, COUNT(*)::int AS visits FROM (SELECT DISTINCT ON (session_id) referrer FROM seen ORDER BY session_id, created_at) first_page
      GROUP BY 1`, now),
    by('country'), by('device'), by('browser'),
    rowsOf(`${SEEN}
      SELECT visitor_id AS id, MAX(created_at) AS last, COUNT(DISTINCT session_id)::int AS visits,
             COUNT(*) FILTER (WHERE is_page)::int AS pages, COUNT(match_id)::int AS matches,
             (SELECT MIN(created_at) FROM site_events e WHERE e.visitor_id = seen.visitor_id) AS first,
             (ARRAY_AGG(country ORDER BY created_at DESC))[1] AS country, (ARRAY_AGG(device ORDER BY created_at DESC))[1] AS device,
             (ARRAY_AGG(browser ORDER BY created_at DESC))[1] AS browser, (ARRAY_AGG(referrer ORDER BY created_at))[1] AS referrer
      FROM seen GROUP BY visitor_id ORDER BY last DESC LIMIT 50`, now),
  ]);
  const sources = new Map();
  for (const { referrer, visits } of referrers) sources.set(sourceOf(referrer), (sources.get(sourceOf(referrer)) || 0) + visits);
  return {
    returning, pages, leagues, slips, countries, devices, browsers,
    sources: [...sources].map(([name, visits]) => ({ name, visits })).sort((a, b) => b.visits - a.visits || (String(a.name) < String(b.name) ? -1 : 1)),
    people: people.map(({ referrer, ...person }) => ({ ...person, source: sourceOf(referrer) })),
  };
}

/** Everything one visitor opened (their last 500 steps), newest visit first. null: nobody has this id. */
export async function visitorHistory(id) {
  const steps = await rowsOf(`${SEEN}
    SELECT session_id, created_at AS at, event_name AS event, referrer, seen.country, device, browser, os,
           CASE WHEN match_id IS NOT NULL THEN '/?match=' || match_id ELSE path END AS path,
           COALESCE(h.short_name || ' v ' || a.short_name, t.short_name, l.name) AS name
    FROM seen
    LEFT JOIN fixtures f ON f.external_id = match_id
    LEFT JOIN teams h ON h.id = f.home_team_id LEFT JOIN teams a ON a.id = f.away_team_id
    LEFT JOIN teams t ON path LIKE '/?team=%' AND t.external_id = substr(path, 8)
    LEFT JOIN leagues l ON path LIKE '/?league=%' AND l.code = substr(path, 10)
    WHERE visitor_id = $4 ORDER BY created_at DESC LIMIT 500`, [new Date(0), 'infinity', [], id]);
  if (!steps.length) return null;
  const { country, device, browser, os } = steps[0];
  return {
    visitor: { country, device, browser, os, first: steps.at(-1).at, last: steps[0].at },
    visits: [...Map.groupBy(steps, (s) => s.session_id).values()].map((visit) => ({
      source: sourceOf(visit.at(-1).referrer),
      steps: visit.reverse().map(({ at, event, path, name }) => ({ at, event, path, name })),
    })),
  };
}
