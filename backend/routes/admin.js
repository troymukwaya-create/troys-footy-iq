// ─── ADMIN ──────────────────────────────────────────────────────────
// What the owner sees at /admin, one address per page. Everything but the login
// needs the token it gives. A query that fails is an error here, never a zero.
//
//   POST /api/admin/login          → { token }
//   GET  /api/admin/overview
//   GET  /api/admin/visitors       ?days=1|7|30|90 &tz=Europe/Warsaw &own=1 counts the owner too
//   POST /api/admin/person         { who } → everything we have under an id or email address
//   POST /api/admin/person/delete  { who } → deletes all of it
//   GET  /api/admin/predictions
//   GET  /api/admin/system
//   POST /api/admin/update         → runs the automatic update now

import crypto from 'node:crypto';
import { Router } from 'express';
import { query, safeQuery } from '../db/index.js';
import { mintToken, passwordMatches, requireAuth } from '../services/adminAuth.js';
import { getRecentResults } from '../services/resultService.js';
import { visitorSummary, visitorDetails } from '../services/siteStats.js';
import { NOBODY, deletePerson, findPerson, keyOf } from '../services/personalData.js';
import { siteHealth } from '../services/siteHealth.js';
import { LOCKED_MODEL_VERSIONS } from '../services/wcDisplayPrediction.js';
import { syncLeagues } from '../jobs/leagueSync.js';

const router = Router();
router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

// ─── Login ──────────────────────────────────────────────────────────

const TRIES = 10; // wrong passwords per address in 15 minutes

router.post('/login', async (req, res) => {
  if (!process.env.ADMIN_PASSWORD) return res.status(503).json({ error: true, message: 'No admin password is set on the server.' });
  // Counted in the database, because every instance has its own memory. The address is stored scrambled.
  const address = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.ip;
  const from = crypto.createHmac('sha256', process.env.ADMIN_PASSWORD).update(String(address)).digest('hex').slice(0, 24);
  const attempt = await safeQuery(`INSERT INTO api_usage_log (source, endpoint, success) VALUES ('admin-login', $1, false) RETURNING id`, [from]);
  const wrong = await safeQuery(`SELECT COUNT(*)::int AS n FROM api_usage_log
    WHERE source = 'admin-login' AND endpoint = $1 AND NOT success AND called_at > NOW() - INTERVAL '15 minutes'`, [from]);
  if (wrong?.rows[0].n > TRIES) return res.status(429).json({ error: true, message: 'Too many wrong passwords. Try again in 15 minutes.' });
  if (!passwordMatches(req.body?.password)) return res.status(401).json({ error: true, message: 'Wrong password.' });
  if (attempt) await safeQuery('UPDATE api_usage_log SET success = true WHERE id = $1', [attempt.rows[0].id]);
  res.json({ error: false, token: mintToken() });
});

// ─── Behind the login ───────────────────────────────────────────────

/** The browsers the owner opened the admin with. Their visits to the site are not counted. */
async function ownDevices(id) {
  const { rows: [known] } = await query(`SELECT value FROM engine_settings WHERE key = 'admin:devices'`);
  const ids = known?.value || [];
  if (!/^[\w-]{8,40}$/.test(id) || ids.includes(id)) return ids; // lib/analytics.js says 'anon' where nothing can be stored
  await query(`INSERT INTO engine_settings (key, value) VALUES ('admin:devices', jsonb_build_array($1::text))
    ON CONFLICT (key) DO UPDATE SET value = engine_settings.value || EXCLUDED.value, updated_at = NOW()
    WHERE NOT engine_settings.value ? $1::text`, [id]);
  return [...ids, id];
}

function timeZone(name) {
  try { return new Intl.DateTimeFormat('en', { timeZone: name }) && (name || 'UTC'); } catch { return 'UTC'; }
}

router.use(requireAuth, async (req, _res, next) => {
  const { days, tz, own } = req.query;
  req.devices = await ownDevices(String(req.headers['x-visitor'] || ''));
  req.asked = { days: [1, 7, 30, 90].find((n) => n === Number(days)) || 30, tz: timeZone(tz), own: own ? [] : req.devices };
  next();
});

const PUBLIC = [LOCKED_MODEL_VERSIONS];

// Ours and the bookmakers' favourite on the same matches: `priced` are the ones that had odds.
const RECORD = `
  WITH graded AS (
    SELECT p.league_code AS code, mp.prediction_correct AS ok, mp.brier_score AS brier, mp.actual_outcome AS actual,
           (p.features->'marketProbs'->>'home')::float / 100 AS h, (p.features->'marketProbs'->>'draw')::float / 100 AS d,
           (p.features->'marketProbs'->>'away')::float / 100 AS a
    FROM model_performance mp JOIN predictions p ON p.id = mp.prediction_id WHERE p.model_version = ANY($1))
  SELECT code, GROUPING(code) = 1 AS whole, COUNT(*)::int AS graded, COUNT(*) FILTER (WHERE ok)::int AS right, AVG(brier)::float AS brier,
         COUNT(h)::int AS priced, COUNT(*) FILTER (WHERE ok AND h IS NOT NULL)::int AS "rightPriced",
         COUNT(*) FILTER (WHERE h IS NOT NULL AND actual = CASE WHEN h >= d AND h >= a THEN 'HOME' WHEN d >= a THEN 'DRAW' ELSE 'AWAY' END)::int AS "marketRight",
         (AVG(brier) FILTER (WHERE h IS NOT NULL))::float AS "brierPriced",
         AVG(((h - (actual = 'HOME')::int) ^ 2 + (d - (actual = 'DRAW')::int) ^ 2 + (a - (actual = 'AWAY')::int) ^ 2) / 3)::float AS "marketBrier"
  FROM graded GROUP BY GROUPING SETS ((), (code)) ORDER BY graded DESC, code`;

async function record() {
  const [{ rows }, { rows: [{ waiting }] }] = await Promise.all([
    query(RECORD, PUBLIC),
    query(`SELECT COUNT(*)::int AS waiting FROM predictions p JOIN fixtures f ON f.id = p.fixture_id
           WHERE p.model_version = ANY($1) AND f.status = 'SCHEDULED' AND f.match_date > NOW()`, PUBLIC),
  ]);
  return { total: rows.find((r) => r.whole), leagues: rows.filter((r) => !r.whole), waiting };
}

router.get('/overview', async (req, res) => {
  const [week, month, { total, waiting }, { problems, runs }] = await Promise.all([
    visitorSummary({ ...req.asked, days: 7 }), visitorSummary({ ...req.asked, days: 30 }), record(), siteHealth(),
  ]);
  res.json({ problems, updatedAt: runs[0]?.at || null, week, days: month.days, record: { ...total, waiting } });
});

router.get('/visitors', async (req, res) => {
  const [summary, details] = await Promise.all([visitorSummary(req.asked), visitorDetails(req.asked)]);
  res.json({ ...summary, ...details, own: req.devices.length });
});

// Asked in the body, because the address of a request ends up in logs.
router.post('/person', async (req, res) => {
  const key = keyOf(req.body?.who), person = await findPerson(key);
  if (person) return res.json(person);
  res.status(404).json({ error: true, message: key === NOBODY
    ? `Browsers that can't keep an id all share "${NOBODY}", so these visits can't be tied to one person.`
    : `We have nothing under "${key}". Check that all of it was copied.` });
});

router.post('/person/delete', async (req, res) => {
  res.json(await deletePerson(keyOf(req.body?.who)));
});

router.get('/predictions', async (_req, res) => {
  const [all, { rows: said }, misses] = await Promise.all([
    record(),
    // How often the result we picked happened, by the chance we gave it.
    query(`SELECT LEAST(GREATEST(FLOOR(top / 10) * 10, 30), 70)::int AS "from", COUNT(*)::int AS matches,
                  COUNT(*) FILTER (WHERE ok)::int AS right, ROUND(AVG(top)::numeric, 1)::float AS said
           FROM (SELECT GREATEST(mp.prob_home, mp.prob_draw, mp.prob_away) AS top, mp.prediction_correct AS ok
                 FROM model_performance mp JOIN predictions p ON p.id = mp.prediction_id WHERE p.model_version = ANY($1)) picks
           GROUP BY 1 ORDER BY 1`, PUBLIC),
    getRecentResults(6, { misses: true }),
  ]);
  res.json({ ...all, said, misses });
});

router.get('/system', async (_req, res) => {
  const [health, ...rows] = await Promise.all([
    siteHealth(),
    query(`SELECT COUNT(*)::int AS today, COUNT(*) FILTER (WHERE NOT success)::int AS failed, MAX(called_at) AS last
           FROM api_usage_log WHERE source = 'footballdata' AND called_at > NOW() - INTERVAL '24 hours'`),
    query(`SELECT COUNT(*)::int AS calls, COALESCE(SUM(cost_usd), 0)::float AS usd FROM api_cost_log WHERE called_at >= date_trunc('month', NOW())`),
    query(`SELECT COUNT(*)::int AS n FROM api_usage_log WHERE source = 'admin-login' AND NOT success AND called_at > NOW() - INTERVAL '7 days'`),
  ]);
  const [scoreCalls, paidCalls, wrong] = rows.map((r) => r.rows[0]);
  res.json({ ...health, scoreCalls, paidCalls, wrongPasswords: wrong.n });
});

router.post('/update', async (_req, res) => {
  res.json({ done: await syncLeagues() });
});

export default router;
