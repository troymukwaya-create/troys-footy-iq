// ─── RESULTS ROUTE ──────────────────────────────────────────────────
// GET /api/results/recent     → the latest graded predictions
// GET /api/results/ledger.csv → every recorded prediction, played or not

import { Router } from 'express';
import { query } from '../db/index.js';
import { getRecentResults } from '../services/resultService.js';
import { LOCKED_MODEL_VERSIONS } from '../services/wcDisplayPrediction.js';
import { cacheFor } from '../services/cdnCache.js';

const router = Router();

router.get('/recent', async (req, res) => {
  const results = await getRecentResults(Math.min(100, parseInt(req.query.limit) || 20));
  if (results.length) cacheFor(res, 600);
  res.json({ error: false, data: results, total: results.length });
});

// .github/workflows/ledger-backup.yml saves a copy of this file to GitHub every day.
router.get('/ledger.csv', async (req, res) => {
  const { rows, fields } = await query(`
    SELECT p.match_external_id AS match_id, to_char(f.match_date AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') AS kickoff_utc,
      p.league_code AS league, p.home_team AS home, p.away_team AS away,
      p.prob_home AS home_pct, p.prob_draw AS draw_pct, p.prob_away AS away_pct,
      to_char(p.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') AS last_updated_utc, p.model_version AS model,
      CASE WHEN mp.id IS NOT NULL THEN COALESCE(f.ft_home_goals, f.home_goals) END AS home_goals,
      CASE WHEN mp.id IS NOT NULL THEN COALESCE(f.ft_away_goals, f.away_goals) END AS away_goals, mp.brier_score AS brier
    FROM predictions p
    JOIN fixtures f ON f.id = p.fixture_id
    LEFT JOIN model_performance mp ON mp.prediction_id = p.id
    WHERE p.model_version = ANY($1)
    ORDER BY f.match_date, p.id`, [LOCKED_MODEL_VERSIONS]);
  const cell = (v) => (/[",\n]/.test(v ?? '') ? `"${String(v).replaceAll('"', '""')}"` : v ?? '');
  const names = fields.map((f) => f.name);
  cacheFor(res, 3600);
  res.type('text/csv').send([names, ...rows.map((r) => names.map((n) => cell(r[n])))].join('\n') + '\n');
});

export default router;
