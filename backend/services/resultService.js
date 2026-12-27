// ─── RESULT INGESTION + FEEDBACK LOOP ───────────────────────────────
// Fetches final scores for completed matches, updates the fixtures table,
// fills in prediction.actual_result, and computes per-match metrics.
// This is the core feedback loop that enables continuous model evaluation.

import { safeQuery, isDbAvailable, getClient } from '../db/index.js';
import * as fd from './footballdata.js';
import apisports from './apisports.js';
import { gradeRow } from '../engine/grading.js';
import { reviewMatch } from '../engine/clubReview.js';
import { LOCKED_MODEL_VERSIONS } from './wcDisplayPrediction.js';

/**
 * The 1X2 outcome a prediction is scored against — ALWAYS the 90-minute
 * (regulation) result. 1X2 / O-U / BTTS are 90-minute markets; a knockout
 * decided in extra time must still score on the 90' score (a 1-1 that ends
 * 2-1 in ET is a DRAW for 1X2). ft_* hold the 90' score (API-Football
 * `score.fulltime` / football-data `regularTime`); we fall back to the final
 * score only for fixtures ingested before the ft_* columns existed.
 * P(advance) is a SEPARATE market (features.advance) and never scored here.
 *
 * Mirrors the SQL CASE in gradeFinished — exported so the contract is tested.
 */
export function outcome90(ftHome, ftAway, finalHome = null, finalAway = null) {
  const h = ftHome != null ? Number(ftHome) : (finalHome != null ? Number(finalHome) : null);
  const a = ftAway != null ? Number(ftAway) : (finalAway != null ? Number(finalAway) : null);
  if (h == null || a == null || Number.isNaN(h) || Number.isNaN(a)) return null;
  if (h > a) return 'HOME';
  if (h === a) return 'DRAW';
  return 'AWAY';
}

/**
 * How a finished game was decided — 'FT' | 'AET' | 'PEN' — plus the
 * advancing side and the shootout score, normalised across both providers.
 * API-Football rows carry statusRaw ('FT'/'AET'/'PEN') + penalty{home,away};
 * football-data rows carry duration ('REGULAR'/'EXTRA_TIME'/
 * 'PENALTY_SHOOTOUT') + winner ('HOME_TEAM'/'AWAY_TEAM'/'DRAW').
 * The advancing side is DISPLAY-ONLY — grading stays on the 90' ft_* score.
 */
export function deciderOf(match) {
  const raw = String(match.statusRaw || '').toUpperCase();
  const dur = String(match.duration || '').toUpperCase();
  const decidedBy = raw === 'PEN' || dur === 'PENALTY_SHOOTOUT' ? 'PEN'
    : raw === 'AET' || dur === 'EXTRA_TIME' ? 'AET'
    : 'FT';
  const penH = match.penalty?.home ?? null;
  const penA = match.penalty?.away ?? null;
  let winner = null;
  if (decidedBy === 'PEN') {
    if (penH != null && penA != null && penH !== penA) winner = penH > penA ? 'HOME' : 'AWAY';
    else if (match.winner === 'HOME_TEAM') winner = 'HOME';
    else if (match.winner === 'AWAY_TEAM') winner = 'AWAY';
  } else if (decidedBy === 'AET') {
    const h = match.score?.home, a = match.score?.away; // final score includes ET
    if (h != null && a != null && h !== a) winner = h > a ? 'HOME' : 'AWAY';
    else if (match.winner === 'HOME_TEAM') winner = 'HOME';
    else if (match.winner === 'AWAY_TEAM') winner = 'AWAY';
  }
  return { decidedBy, penH: decidedBy === 'PEN' ? penH : null, penA: decidedBy === 'PEN' ? penA : null, winner };
}

/**
 * Ingest results for recently finished matches.
 * Pipeline:
 *   1. Fetch finished matches from football-data.org (last N days)
 *   2. Upsert final scores into fixtures table
 *   3. Grade the predictions (gradeFinished)
 *
 * @param {number} lookbackDays - How many days back to check (default 3)
 * @returns {Object} { updated, evaluated, metrics }
 */
export async function ingestResults(lookbackDays = 3) {
  if (!isDbAvailable()) {
    return { error: 'Database not available', updated: 0, evaluated: 0 };
  }

  console.log(`[RESULTS] Ingesting finished matches from last ${lookbackDays} days...`);

  // ─── Step 1: Fetch finished matches (football-data.org + API-Football) ──
  // The World Cup and other API-Football competitions carry apf_ external IDs
  // and are NOT in football-data.org's feed, so we must pull finished matches
  // from BOTH sources — otherwise those predictions (the entire World Cup
  // included) never get a final score and never enter model_performance.
  let finishedMatches = [];

  try {
    const today = new Date().toISOString().split('T')[0];
    const past = new Date(Date.now() - lookbackDays * 86400000).toISOString().split('T')[0];
    const response = await fd.client.get('matches', {
      params: {
        competitions: fd.LEAGUE_CODES.join(','),
        dateFrom: past,
        dateTo: today,
        status: 'FINISHED',
      },
    });
    finishedMatches = (response.data.matches || []).map(fd.normalise);
  } catch (err) {
    console.error('[RESULTS] football-data.org finished fetch failed:', err.message);
  }

  // World Cup + other API-Football competitions (apf_ IDs).
  try {
    const apfFinished = await apisports.getRecentFixtures(lookbackDays);
    finishedMatches = [...finishedMatches, ...apfFinished];
  } catch (err) {
    console.error('[RESULTS] API-Football finished fetch failed:', err.message);
  }

  if (finishedMatches.length === 0) {
    console.log('[RESULTS] No finished matches found.');
    return { updated: 0, evaluated: 0 };
  }

  console.log(`[RESULTS] Found ${finishedMatches.length} finished matches.`);

  // ─── Step 2: Update fixtures with final scores ────────────────
  // home_goals/away_goals = FINAL score (display: includes extra time).
  // ft_home_goals/ft_away_goals = 90-MINUTE score — what 1X2 / O-U / BTTS
  // markets settle on. Both sources expose it as match.fullTime; matches
  // decided in extra time were previously scored against the wrong market.
  let updated = 0;
  for (const match of finishedMatches) {
    if (match.score?.home == null || match.score?.away == null) continue;

    const ft90Home = match.fullTime?.home ?? match.score.home;
    const ft90Away = match.fullTime?.away ?? match.score.away;
    // Knockout decider (display-only; grading stays on ft_*). The extra
    // `decided_by IS NULL` arm backfills already-FINISHED rows once (e.g.
    // pens games ingested before these columns existed).
    const dec = deciderOf(match);

    const result = await safeQuery(
      `UPDATE fixtures SET
        status = 'FINISHED',
        home_goals = $1,
        away_goals = $2,
        ft_home_goals = $3,
        ft_away_goals = $4,
        decided_by = $5,
        pen_home_goals = $6,
        pen_away_goals = $7,
        decided_winner = $8
      WHERE external_id = $9 AND (status != 'FINISHED' OR home_goals IS NULL OR ft_home_goals IS NULL OR decided_by IS NULL)
      RETURNING id`,
      [match.score.home, match.score.away, ft90Home, ft90Away,
        dec.decidedBy, dec.penH, dec.penA, dec.winner, match.id]
    );

    if (result?.rows?.[0]) updated++;
  }
  console.log(`[RESULTS] Updated ${updated} fixture scores.`);

  // ─── Steps 3-6: grade ─────────────────────────────────────────
  const graded = await gradeFinished();
  const marketEvaluated = await evaluateMarketPredictions();
  return { updated, ...graded, marketEvaluated };
}

/**
 * Grade every finished match that has a prediction: fill actual_result, store
 * the per-match scores and one summary row per model. All of it or none of it,
 * so a run that dies halfway cannot drop a match from the public record.
 *
 * Safe to run any number of times. A corrected score is graded again; a match
 * decided off the pitch is not graded; a prediction stored after kickoff never
 * counts.
 */
export async function gradeFinished() {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(`
      UPDATE predictions p SET actual_result = r.outcome, evaluated_at = NOW()
      FROM (
        SELECT id, match_date,
               CASE SIGN(COALESCE(ft_home_goals, home_goals) - COALESCE(ft_away_goals, away_goals))
                 WHEN 1 THEN 'HOME' WHEN 0 THEN 'DRAW' WHEN -1 THEN 'AWAY' END AS outcome
        FROM fixtures
        WHERE status = 'FINISHED' AND decided_by IS DISTINCT FROM 'AWD'
      ) r
      WHERE p.fixture_id = r.id AND r.outcome IS NOT NULL
        AND p.actual_result IS DISTINCT FROM r.outcome
        AND p.created_at < r.match_date
      RETURNING p.*`);

    // Every public number reads model_performance, so only the models the site
    // stands behind go in. Shadow and retired models keep their actual_result.
    const scored = rows.filter(p => LOCKED_MODEL_VERSIONS.includes(p.model_version)).map(p => ({ p, m: computeMatchMetrics(p) }));
    const summary = [];
    if (scored.length) {
      await client.query('DELETE FROM model_performance WHERE prediction_id = ANY($1)', [scored.map(({ p }) => p.id)]);
      await client.query(`
        INSERT INTO model_performance (prediction_id, match_external_id, fixture_id,
          log_loss, brier_score, prediction_correct, predicted_outcome, actual_outcome,
          prob_home, prob_draw, prob_away, odds_home, odds_draw, odds_away,
          value_edge_home, value_edge_draw, value_edge_away)
        SELECT p.id, p.match_external_id, p.fixture_id,
          m."logLoss", m."brierScore", m.correct, m.predicted, m.actual,
          p.prob_home, p.prob_draw, p.prob_away, p.odds_home, p.odds_draw, p.odds_away,
          p.value_edge_home, p.value_edge_draw, p.value_edge_away
        FROM jsonb_to_recordset($1::jsonb) AS m(id int, "logLoss" float, "brierScore" float, correct boolean, predicted text, actual text)
        JOIN predictions p ON p.id = m.id`,
      [JSON.stringify(scored.map(({ p, m }) => ({ id: p.id, ...m })))]);

      for (const [version, group] of Map.groupBy(scored, ({ p }) => p.model_version)) {
        const n = group.length;
        const mean = (f) => group.reduce((sum, { m }) => sum + f(m), 0) / n;
        const run = {
          model: version, evaluated: n,
          accuracy: parseFloat((100 * mean(m => m.correct)).toFixed(1)),
          avgBrierScore: parseFloat(mean(m => m.brierScore).toFixed(4)),
          avgLogLoss: parseFloat(mean(m => m.logLoss).toFixed(4)),
        };
        await client.query(
          `INSERT INTO model_runs (model_version, run_type, matches_evaluated, accuracy, brier_score, log_loss, details)
           VALUES ($1, 'result_ingest', $2, $3, $4, $5, $6)`,
          [version, n, run.accuracy, run.avgBrierScore, run.avgLogLoss, JSON.stringify(run)]);
        summary.push(run);
      }
    }
    await client.query('COMMIT');
    if (rows.length) console.log('[RESULTS] Graded', JSON.stringify(summary), `(+${rows.length - scored.length} private)`);
    return { evaluated: scored.length, shadowEvaluated: rows.length - scored.length, metrics: summary };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Graded matches with their prediction, the latest first. With `misses` only the ones we
 * got wrong, starting with the result we gave the least chance.
 */
export async function getRecentResults(limit = 20, { misses = false } = {}) {
  if (!isDbAvailable()) return [];

  const result = await safeQuery(`
    SELECT
      mp.match_external_id,
      mp.predicted_outcome,
      mp.actual_outcome,
      mp.prediction_correct,
      mp.log_loss,
      mp.brier_score,
      mp.prob_home, mp.prob_draw, mp.prob_away,
      mp.odds_home, mp.odds_draw, mp.odds_away,
      mp.value_edge_home, mp.value_edge_draw, mp.value_edge_away,
      p.home_team, p.away_team, p.risk_level, p.model_version, p.league_code,
      h.logo_url AS home_crest, a.logo_url AS away_crest, h.tla AS home_tla, a.tla AS away_tla,
      f.home_goals, f.away_goals, f.ft_home_goals, f.ft_away_goals,
      f.decided_by, f.pen_home_goals, f.pen_away_goals, f.decided_winner,
      f.match_date, f.ht_home, f.ht_away, f.stats, p.features->'goals' AS goals
    FROM model_performance mp
    JOIN predictions p ON mp.prediction_id = p.id
    LEFT JOIN fixtures f ON mp.fixture_id = f.id
    LEFT JOIN teams h ON h.id = f.home_team_id
    LEFT JOIN teams a ON a.id = f.away_team_id
    ${misses ? `WHERE NOT mp.prediction_correct
    ORDER BY CASE mp.actual_outcome WHEN 'HOME' THEN mp.prob_home WHEN 'DRAW' THEN mp.prob_draw ELSE mp.prob_away END,` : 'ORDER BY'}
      f.match_date DESC NULLS LAST, mp.id DESC
    LIMIT $1
  `, [limit]);

  // Attach the graded verdict so every consumer (CEO ledger, social cards)
  // renders the same honest grade instead of the crude prediction_correct
  // binary. Outcome-only here (scoreline lives on the analysis verdict);
  // prediction_correct is preserved for back-compat and aggregate accuracy.
  return (result?.rows || []).map(({ stats, goals, ht_home, ht_away, ...row }) => ({
    ...row,
    grade: gradeRow(row),
    review: goals && reviewMatch({
      home: row.home_team, away: row.away_team, goals, stats,
      probabilities: { home: row.prob_home, draw: row.prob_draw, away: row.prob_away },
      score: [row.ft_home_goals ?? row.home_goals, row.ft_away_goals ?? row.away_goals], half: ht_home == null ? null : [ht_home, ht_away],
    }).title,
  }));
}

// ─── Metrics Computation ────────────────────────────────────────────

/**
 * Compute log loss, brier score, and correctness for a single prediction.
 */
function computeMatchMetrics(pred) {
  const pH = (pred.prob_home || 33.3) / 100;
  const pD = (pred.prob_draw || 33.3) / 100;
  const pA = (pred.prob_away || 33.3) / 100;

  const actual = pred.actual_result;
  if (!actual) return null;

  const yH = actual === 'HOME' ? 1 : 0;
  const yD = actual === 'DRAW' ? 1 : 0;
  const yA = actual === 'AWAY' ? 1 : 0;

  // Brier Score: (1/3) * Σ(p_i - y_i)²
  const brierScore = (Math.pow(pH - yH, 2) + Math.pow(pD - yD, 2) + Math.pow(pA - yA, 2)) / 3;

  // Log Loss: -Σ y_i * log(p_i)
  const eps = 1e-10;
  const logLoss = -(yH * Math.log(Math.max(pH, eps)) + yD * Math.log(Math.max(pD, eps)) + yA * Math.log(Math.max(pA, eps)));

  // Predicted outcome (argmax)
  const predicted = pH >= pD && pH >= pA ? 'HOME' : pD >= pH && pD >= pA ? 'DRAW' : 'AWAY';
  const correct = predicted === actual;

  return {
    brierScore: parseFloat(brierScore.toFixed(4)),
    logLoss: parseFloat(logLoss.toFixed(4)),
    correct,
    predicted,
    actual,
  };
}

/**
 * Evaluate market-level predictions (BTTS, O/U, etc.) against actual results.
 * Updates market_predictions.actual_hit for each market.
 *
 * @returns {number} Number of market predictions evaluated
 */
async function evaluateMarketPredictions() {
  if (!isDbAvailable()) return 0;

  try {
    // Get unevaluated market predictions where the match has finished
    const result = await safeQuery(`
      SELECT
        mp_m.id as market_pred_id,
        mp_m.market_type,
        mp_m.predicted_prob,
        COALESCE(f.ft_home_goals, f.home_goals) as home_goals,
        COALESCE(f.ft_away_goals, f.away_goals) as away_goals
      FROM market_predictions mp_m
      JOIN predictions p ON mp_m.prediction_id = p.id
      JOIN fixtures f ON p.fixture_id = f.id
      WHERE mp_m.actual_hit IS NULL
        AND f.status = 'FINISHED'
        AND f.home_goals IS NOT NULL
        AND f.away_goals IS NOT NULL
      LIMIT 500
    `);

    const rows = result?.rows || [];
    if (rows.length === 0) return 0;

    let evaluated = 0;

    for (const row of rows) {
      const hit = evaluateMarketOutcome(row.market_type, row.home_goals, row.away_goals);
      if (hit === null) continue; // Unknown market type

      await safeQuery(
        `UPDATE market_predictions SET actual_hit = $1 WHERE id = $2`,
        [hit, row.market_pred_id]
      );
      evaluated++;
    }

    return evaluated;
  } catch (err) {
    console.error('[RESULTS] Market evaluation failed:', err.message);
    return 0;
  }
}

/**
 * Determine if a specific market outcome was a hit.
 */
function evaluateMarketOutcome(marketType, homeGoals, awayGoals) {
  const totalGoals = homeGoals + awayGoals;

  switch (marketType) {
    case 'HOME_WIN':   return homeGoals > awayGoals;
    case 'DRAW':       return homeGoals === awayGoals;
    case 'AWAY_WIN':   return homeGoals < awayGoals;
    case 'OVER_15':    return totalGoals > 1.5;
    case 'OVER_25':    return totalGoals > 2.5;
    case 'OVER_35':    return totalGoals > 3.5;
    case 'UNDER_25':   return totalGoals < 2.5;
    case 'UNDER_35':   return totalGoals < 3.5;
    case 'BTTS_YES':   return homeGoals > 0 && awayGoals > 0;
    case 'BTTS_NO':    return homeGoals === 0 || awayGoals === 0;
    default:           return null;
  }
}

export default {
  ingestResults,
  gradeFinished,
  getRecentResults,
  evaluateMarketPredictions,
};
