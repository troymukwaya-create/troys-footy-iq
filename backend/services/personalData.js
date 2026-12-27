// ─── WHAT WE HAVE ABOUT ONE PERSON ──────────────────────────────────
// For people who write to the address on the privacy page: everything stored under
// the random id of their browser or under their email address, and its deletion.
// A new table or column about people belongs in both functions here, and on that page.

import { query } from '../db/index.js';
import { visitorHistory } from './siteStats.js';

const rowsOf = async (...args) => (await query(...args)).rows;

const ID = /[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}|\b[\da-f]{16}\b(?!@)/i; // the short kind comes from older browsers (lib/analytics.js)
const EMAIL = /[^\s<>()[\]",;:]+@[^\s<>()[\]"',;:!?]+\.[^\s<>()[\]"',;:!?.]+/;

/** Browsers that can't keep an id all send this one (lib/analytics.js), so it is nobody's. */
export const NOBODY = 'anon';

/** The id or address in what the owner pasted, which may have a name or quotes around it. */
export function keyOf(pasted) {
  const text = String(pasted ?? '').trim();
  return text.match(ID)?.[0].toLowerCase() || text.match(EMAIL)?.[0].toLowerCase() || text;
}

/** The id and the addresses that belong together: the old sign-up box stored an address with the id of its browser. */
async function belongsTo(key) {
  if (key === NOBODY) return [null, []];
  const signedUp = await rowsOf('SELECT email, visitor_id AS id FROM subscribers WHERE email = $1 OR visitor_id = $1', [key]);
  if (!key.includes('@')) return [key, signedUp.map((s) => s.email)];
  const id = signedUp[0]?.id;
  return [id === NOBODY ? null : id ?? null, [key]];
}

/** Everything stored about the person with this key. null: nothing. */
export async function findPerson(key) {
  const [id, emails] = await belongsTo(key);
  const [history, records, slips, addresses] = await Promise.all([
    id && visitorHistory(id),
    // The newest thousand as they are stored, with those the pages no longer count; `total` counts them all.
    rowsOf(`SELECT created_at AS at, event_name AS event, path, referrer, country, device, browser, os, session_id AS visit, props, COUNT(*) OVER ()::int AS total
            FROM site_events WHERE visitor_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1000`, [id]),
    rowsOf('SELECT code, legs, combined_odds AS odds, hits, created_at AS at FROM shared_slips WHERE visitor = $1 ORDER BY created_at DESC', [id]),
    rowsOf(`SELECT asked.email, s.source, s.status, s.prefs, s.created_at AS since,
                   CASE WHEN u.id IS NOT NULL THEN json_build_object('since', u.created_at, 'last', u.last_login_at) END AS account,
                   (SELECT COUNT(*)::int FROM login_tokens t WHERE t.email = asked.email) AS links,
                   (SELECT COALESCE(json_agg(json_build_object('label', label, 'legs', legs, 'odds', combined_odds, 'at', created_at) ORDER BY created_at DESC), '[]')
                    FROM saved_slips WHERE user_id = u.id) AS saved
            FROM unnest($1::text[]) AS asked(email) LEFT JOIN subscribers s ON s.email = asked.email LEFT JOIN users u ON u.email = asked.email
            WHERE s.id IS NOT NULL OR u.id IS NOT NULL OR EXISTS (SELECT 1 FROM login_tokens t WHERE t.email = asked.email)`, [emails]),
  ]);
  if (!records.length && !slips.length && !addresses.length) return null;
  return { id, ...history, records, slips, addresses };
}

/** Deletes all that findPerson shows, in one statement: all of it or nothing. An account takes its logins and saved slips along. */
export async function deletePerson(key) {
  const [deleted] = await rowsOf(`
    WITH records AS (DELETE FROM site_events WHERE visitor_id = $1 RETURNING 1),
         slips AS (DELETE FROM shared_slips WHERE visitor = $1 RETURNING 1),
         signed_up AS (DELETE FROM subscribers WHERE email = ANY($2) RETURNING email),
         links AS (DELETE FROM login_tokens WHERE email = ANY($2) RETURNING email),
         accounts AS (DELETE FROM users WHERE email = ANY($2) RETURNING email)
    SELECT (SELECT COUNT(*)::int FROM records) AS records, (SELECT COUNT(*)::int FROM slips) AS slips,
           (SELECT COUNT(*)::int FROM (SELECT email FROM signed_up UNION SELECT email FROM links UNION SELECT email FROM accounts) e) AS addresses`,
    await belongsTo(key));
  return deleted;
}
