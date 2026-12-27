// ─── SITE HEALTH ────────────────────────────────────────────────────
// What the owner has to know about the machinery, for the admin pages: did the
// automatic updates run, is anything missing, is a free limit close.

import { query } from '../db/index.js';
import { hasLiveFeed } from './bsd.js';
import { DIVISIONS } from './footballDataCsv.js';
import { CLUB_MODEL_VERSION } from '../engine/clubModel.js';

const MIN = 60000, HOUR = 60 * MIN;
const FREE_STORAGE = 1e9; // Neon's free plan, neon.com/pricing on 25 December 2026
const PAID = { APISPORTS_KEY: 'API-Football', THE_ODDS_API_KEY: 'The Odds API', ANTHROPIC_API_KEY: 'Claude' };

/** Vercel starts an update every half hour from 08:00 UTC to midnight (vercel.json). Two missed ones are worth a word. */
export function isLate(now, last) {
  const start = new Date(now).setUTCHours(8, 0, 0, 0);
  return now > start && now - Math.max(last || 0, start) > 75 * MIN;
}

/**
 * @returns {Promise<{problems: Array<{kind: string}>, runs: Array, parts: Array, quota: Object|null, database: Object}>}
 *   problems: only what needs a look; the pages have the words for each kind
 */
export async function siteHealth() {
  const [steps, updates, [match], [{ bytes }], [live]] = (await Promise.all([
    query(`SELECT substr(key, 6) AS name, value, updated_at AS at FROM engine_settings WHERE starts_with(key, 'sync:') ORDER BY key`),
    query(`SELECT called_at AS at, success AS ok, response_time_ms AS ms, endpoint AS did FROM api_usage_log WHERE source = 'sync' ORDER BY called_at DESC LIMIT 48`),
    query(`
      SELECT COUNT(*) FILTER (WHERE f.status = 'SCHEDULED' AND f.match_date > NOW() AND p.id IS NULL AND l.code = ANY($2))::int AS unpredicted,
             COUNT(*) FILTER (WHERE f.status = 'FINISHED' AND f.match_date < NOW() - INTERVAL '6 hours' AND f.decided_by IS DISTINCT FROM 'AWD'
                              AND p.id IS NOT NULL AND p.actual_result IS NULL)::int AS ungraded,
             COUNT(*) FILTER (WHERE f.status IN ('SCHEDULED', 'IN_PLAY', 'PAUSED') AND f.match_date < NOW() - INTERVAL '4 hours')::int AS unfinished
      FROM fixtures f JOIN leagues l ON l.id = f.league_id
      LEFT JOIN predictions p ON p.fixture_id = f.id AND p.model_version = $1 AND p.created_at < f.match_date
      WHERE f.match_date BETWEEN NOW() - INTERVAL '14 days' AND NOW() + INTERVAL '2 days'`, [CLUB_MODEL_VERSION, Object.keys(DIVISIONS)]),
    query('SELECT pg_database_size(current_database())::float AS bytes'),
    query(`SELECT value FROM engine_settings WHERE key = 'live:quota'`),
  ])).map((r) => r.rows);

  const parts = steps.map(({ name, value, at }) => ({ name, at, error: value.error || null, since: value.since ? new Date(value.since) : null }));
  const runs = updates.map(({ did, ...run }) => ({ ...run, ...JSON.parse(did) }));
  const quota = live?.value.resetAt > Date.now() ? live.value : null; // a new day starts with all of them
  const failing = parts.filter((p) => p.error && Date.now() - p.since > 40 * MIN).map((p) => p.name); // tried again at least once
  const paid = Object.keys(PAID).filter((key) => process.env[key]).map((key) => PAID[key]);

  const problems = [
    isLate(Date.now(), runs[0]?.at) && { kind: 'late', at: runs[0]?.at || null },
    failing.length && { kind: 'failed', parts: failing },
    match.unpredicted && { kind: 'unpredicted', n: match.unpredicted },
    match.unfinished && { kind: 'unfinished', n: match.unfinished },
    match.ungraded && { kind: 'ungraded', n: match.ungraded },
    !hasLiveFeed() && { kind: 'live-key' },
    hasLiveFeed() && quota?.left < 500 && { kind: 'live-calls', left: quota.left, resetAt: new Date(quota.resetAt) },
    bytes > 0.8 * FREE_STORAGE && { kind: 'storage' },
    paid.length && { kind: 'paid', names: paid },
  ].filter(Boolean);
  return { problems, runs, parts, quota, database: { bytes, limit: FREE_STORAGE } };
}
