// ─── LEAGUE SYNC ────────────────────────────────────────────────────
// Keeps the database current: fixtures, scores, tables, predictions, grades.
// Vercel calls it all day long (vercel.json → schedules → GET /api/sync) and
// /api/fixtures/live runs the light version while a match is on.
//
// Every step is claimed in engine_settings before it runs, so calls that
// overlap, repeat or come from a stranger find nothing to do. A step that fails
// is due again a minute later (a day later if they refuse to answer), one whose
// run was cut off after five minutes. The free match API allows 10 calls a
// minute, so an empty database takes a few runs to fill.

import { query } from '../db/index.js';
import * as fd from '../services/footballdata.js';
import { DIVISIONS, dayOf, seasonCodes, fetchResults, fetchUpcomingOdds, pairTeams } from '../services/footballDataCsv.js';
import { saveMatches, saveTable } from '../services/matchStore.js';
import { gradeFinished } from '../services/resultService.js';
import { CLUB_MODEL_VERSION, marketGoals, fitRatings, ratingGoals, predictClub } from '../engine/clubModel.js';

const MINUTE = 60, HOUR = 3600, DAY = 86400, ONCE = 3650 * DAY; // seconds
const BUSY = 5 * MINUTE; // a step still busy after this was cut off
const PREDICT_DAYS = 21;

const setSetting = (key, value) => query(
  `INSERT INTO engine_settings (key, value) VALUES ($1, $2)
   ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`, [key, JSON.stringify(value)]);

/** Settings whose key starts with `prefix`, without the prefix. */
async function getSettings(prefix) {
  const { rows } = await query(`SELECT key, value, updated_at FROM engine_settings WHERE starts_with(key, $1)`, [prefix]);
  return Object.fromEntries(rows.map(r => [r.key.slice(prefix.length), r]));
}

/**
 * @param {{full?: boolean}} options - full: everything that is due; otherwise only scores and grades
 * @returns {Promise<Object>} what ran: step → count, or 'failed'
 */
export async function syncLeagues({ full = true } = {}) {
  const done = {};
  const claims = await getSettings('sync:');
  const lastRun = (name) => claims[name]?.updated_at.getTime() ?? 0;

  const step = async (name, every, fn) => {
    const wait = claims[name]?.value.busy ? Math.min(every, BUSY) : every;
    if (Date.now() - lastRun(name) < wait * 1000) return;
    const key = 'sync:' + name;
    const claim = await query(
      `INSERT INTO engine_settings (key, value) VALUES ($1, '{"busy": true}')
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
       WHERE engine_settings.updated_at < NOW() - make_interval(secs => $2)
       RETURNING key`, [key, wait]);
    if (!claim.rowCount) return; // another run has it
    let dueIn = every;
    try {
      done[name] = await fn();
    } catch (err) {
      done[name] = 'failed';
      console.error(`[SYNC] ${name} failed:`, err.message);
      dueIn = [403, 404].includes(err.response?.status) ? Math.min(every, DAY) : MINUTE;
    }
    await query(`UPDATE engine_settings SET value = '{}', updated_at = NOW() - make_interval(secs => $2) WHERE key = $1`, [key, every - dueIn]);
  };

  // One call a minute stays free for live scores.
  let callsLeft = 9;
  const get = async (path, params) => {
    try {
      const res = await fd.client.get(path, { params });
      callsLeft = Number(res.headers['x-requests-available-minute'] ?? callsLeft - 1);
      return res.data;
    } catch (err) {
      callsLeft = err.response?.status === 429 ? 0 : callsLeft - 1;
      throw err;
    }
  };
  const apiStep = (name, every, fn) => (callsLeft > 1 ? step(name, every, fn) : undefined);
  // Cup ties not drawn yet come without teams.
  const save = (data, options) => saveMatches(data.matches.filter(m => m.homeTeam?.id && m.awayTeam?.id).map(fd.normalise), options);

  // ─── Scores around today, all leagues in one call ─────────────────
  const { rows: [{ live }] } = await query(`
    SELECT EXISTS (SELECT 1 FROM fixtures WHERE status IN ('SCHEDULED', 'IN_PLAY', 'PAUSED')
      AND match_date BETWEEN NOW() - INTERVAL '4 hours' AND NOW() + INTERVAL '2 minutes') AS live`);
  const date = (days) => new Date(Date.now() + days * DAY * 1000).toISOString().slice(0, 10);
  await step('matches', live ? 55 : 10 * MINUTE, async () => save(
    await get('matches', { competitions: fd.LEAGUE_CODES.join(','), dateFrom: date(-2), dateTo: date(8) })));

  if (full) {
    // ─── Whole seasons, then tables, then last season (for head-to-heads) ─
    for (const code of fd.LEAGUE_CODES) {
      await apiStep(`season:${code}`, DAY, async () => save(await get(`competitions/${code}/matches`)));
    }
    const { rows: finished } = await query(`
      SELECT l.code, MAX(f.match_date) AS kickoff FROM fixtures f JOIN leagues l ON l.id = f.league_id
      WHERE f.status = 'FINISHED' GROUP BY l.code`);
    const lastKickoff = Object.fromEntries(finished.map(r => [r.code, r.kickoff.getTime()]));
    for (const code of fd.LEAGUE_CODES) {
      // Refresh soon after a match ends; the table can lag the final whistle a little.
      const moved = lastKickoff[code] > lastRun(`table:${code}`) - 3 * HOUR * 1000;
      await apiStep(`table:${code}`, moved ? 30 * MINUTE : DAY, async () => {
        const { season, standings } = await get(`competitions/${code}/standings`);
        const table = standings.find(s => s.type === 'TOTAL').table;
        return saveTable(code, parseInt(season.startDate, 10), table.map(r => ({ ...r, team: fd.normaliseTeam(r.team) })));
      });
    }
    const lastSeason = 2000 + Number(seasonCodes(2)[0].slice(0, 2));
    for (const code of fd.LEAGUE_CODES) {
      await apiStep(`past:${code}:${lastSeason}`, ONCE, async () =>
        save(await get(`competitions/${code}/matches`, { season: lastSeason }), { past: true }));
    }

    // ─── Ratings and odds: free files, no call limit ──────────────────
    await Promise.all(Object.keys(DIVISIONS)
      .filter(code => lastKickoff[code])
      .map(code => step(`ratings:${code}`, 20 * HOUR, () => rateLeague(code))));
    await step('odds', 3 * HOUR, async () => {
      const odds = await fetchUpcomingOdds();
      await setSetting('club:odds', odds);
      return odds.length;
    });
  }

  if (Object.keys(done).length) {
    if (full) done.predicted = await predictUpcoming();
    done.graded = (await gradeFinished()).evaluated;
    console.log('[SYNC]', JSON.stringify(done));
  }
  return done;
}

/** Fit one league's ratings and pair its team names with our ids. */
async function rateLeague(code) {
  const [csv, { rows }, stored] = await Promise.all([
    fetchResults(DIVISIONS[code], seasonCodes(2)),
    query(`SELECT f.match_date, h.external_id AS home, a.external_id AS away, f.home_goals, f.away_goals
           FROM fixtures f JOIN leagues l ON l.id = f.league_id
           JOIN teams h ON h.id = f.home_team_id JOIN teams a ON a.id = f.away_team_id
           WHERE l.code = $1 AND f.status = 'FINISHED'`, [code]),
    getSettings(`club:${code}`),
  ]);
  const ours = rows.map(r => ({ day: dayOf(r.match_date), home: r.home, away: r.away, score: [r.home_goals, r.away_goals] }));
  const names = pairTeams(csv, ours, stored['']?.value.names);
  const ratings = fitRatings(csv.map(m => ({ ...m, goals: marketGoals(m.close) })), dayOf(new Date()));
  await setSetting(`club:${code}`, { ...ratings, names });
  return Object.keys(names).length;
}

/**
 * Record a prediction for every league match of the next three weeks, and
 * update it when the ratings or the odds move. Nothing is written once a match
 * has kicked off: the last version before kickoff is the one that gets graded.
 * @returns {Promise<number>} predictions added or changed
 */
async function predictUpcoming() {
  const [league, { rows: upcoming }] = await Promise.all([
    getSettings('club:'),
    query(`SELECT f.id, f.external_id, l.code, h.external_id AS home, a.external_id AS away,
                  h.short_name AS home_team, a.short_name AS away_team, p.features->'odds' AS odds
           FROM fixtures f JOIN leagues l ON l.id = f.league_id
           JOIN teams h ON h.id = f.home_team_id JOIN teams a ON a.id = f.away_team_id
           LEFT JOIN predictions p ON p.fixture_id = f.id AND p.model_version = $1
           WHERE f.status = 'SCHEDULED' AND f.match_date BETWEEN NOW() AND NOW() + make_interval(days => $2)
             AND l.code = ANY($3)`, [CLUB_MODEL_VERSION, PREDICT_DAYS, Object.keys(DIVISIONS)]),
  ]);
  const posted = new Map((league.odds?.value || []).map(o => [`${o.div}|${o.home}|${o.away}`, o.pre]));

  const rows = [];
  for (const m of upcoming) {
    const rated = league[m.code]?.value;
    if (!rated) continue;
    const home = rated.names[m.home], away = rated.names[m.away];
    // The odds file covers a few days at a time: once a match had odds, keep them.
    const odds = posted.get(`${DIVISIONS[m.code]}|${home}|${away}`) || m.odds;
    const modelGoals = ratingGoals(rated, home, away);
    const market = odds && marketGoals(odds);
    const call = predictClub(modelGoals, market);
    const edge = (k) => call.marketProbs && call.probabilities[k] - call.marketProbs[k];
    rows.push({
      fixture_id: m.id, match_external_id: m.external_id, home_team: m.home_team, away_team: m.away_team, league_code: m.code,
      prob_home: call.probabilities.home, prob_draw: call.probabilities.draw, prob_away: call.probabilities.away,
      lambda_home: call.goals[0], lambda_away: call.goals[1],
      risk_level: call.riskLevel, confidence: call.confidence,
      odds_home: odds?.odds[0], odds_draw: odds?.odds[1], odds_away: odds?.odds[2],
      value_edge_home: edge('home'), value_edge_draw: edge('draw'), value_edge_away: edge('away'),
      features: {
        modelGoals, marketGoals: market || null, odds: odds || null,
        modelProbs: call.modelProbs, marketProbs: call.marketProbs, marketWeight: call.marketWeight,
      },
    });
  }
  if (!rows.length) return 0;

  const cols = Object.keys(rows[0]).filter(c => c !== 'fixture_id');
  const list = (prefix, names = cols) => names.map(c => prefix + c).join(', ');
  const numbers = cols.filter(c => /^(prob|odds)_/.test(c));
  const { rowCount } = await query(`
    INSERT INTO predictions AS p (fixture_id, model_version, ${list('')})
    SELECT f.id, $2, ${list('r.')}
    FROM jsonb_populate_recordset(NULL::predictions, $1::jsonb) r
    JOIN fixtures f ON f.id = r.fixture_id AND f.match_date > NOW()
    ON CONFLICT (fixture_id, model_version) DO UPDATE SET (${list('')}, created_at) = ROW(${list('EXCLUDED.')}, NOW())
    WHERE p.actual_result IS NULL AND (${list('p.', numbers)}) IS DISTINCT FROM (${list('EXCLUDED.', numbers)})
  `, [JSON.stringify(rows), CLUB_MODEL_VERSION]);
  return rowCount;
}
