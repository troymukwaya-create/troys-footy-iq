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
import { recordApiCall } from '../services/monitor.js';
import { hasLiveFeed, quota, fetchFinished, fetchComing, fetchOdds, fetchMissing, fetchLive, fetchDetails } from '../services/bsd.js';
import { CLUB_MODEL_VERSION, marketGoals, fitRatings, ratingGoals, predictClub, describeCall } from '../engine/clubModel.js';
import { PLACES, emptyForm, addMatch, situation, withForm } from '../engine/clubFactors.js';

const MINUTE = 60, HOUR = 3600, DAY = 86400, ONCE = 3650 * DAY; // seconds
const BUSY = 5 * MINUTE; // a step still busy after this was cut off
const PREDICT_DAYS = 21;

const seasonYear = () => 2000 + Number(seasonCodes(1)[0].slice(0, 2)); // the season 2026/27 is 2026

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
  const done = {}, start = Date.now(), resetAt = quota.resetAt;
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
    let dueIn = every, result = {};
    try {
      done[name] = await fn();
    } catch (err) {
      done[name] = 'failed';
      console.error(`[SYNC] ${name} failed:`, err.message);
      dueIn = [403, 404].includes(err.response?.status) ? Math.min(every, DAY) : MINUTE;
      result = { error: err.message.slice(0, 200), since: claims[name]?.value.since || Date.now() }; // for the admin pages
    }
    await query(`UPDATE engine_settings SET value = $3, updated_at = NOW() - make_interval(secs => $2) WHERE key = $1`, [key, every - dueIn, result]);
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
  if (full && hasLiveFeed()) await step('live:teams', DAY, pairFeedTeams);
  if (live && hasLiveFeed()) await step('live', 55, saveLive);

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
    const lastSeason = seasonYear() - 1;
    for (const code of fd.LEAGUE_CODES) {
      await apiStep(`past:${code}:${lastSeason}`, ONCE, async () =>
        save(await get(`competitions/${code}/matches`, { season: lastSeason }), { past: true }));
    }

    // ─── Ratings and odds: free files, no call limit ──────────────────
    await Promise.all(Object.keys(DIVISIONS)
      .filter(code => lastKickoff[code])
      .map(code => step(`engine:${code}`, 6 * HOUR, () => learnLeague(code))));
    await step('engine:odds', 3 * HOUR, async () => {
      const odds = await fetchUpcomingOdds();
      await setSetting('engine:odds', odds);
      return odds.length;
    });
    if (hasLiveFeed()) {
      await step('live:coming', 10 * MINUTE, saveComing);
      await step('live:final', 10 * MINUTE, saveFinalDetails);
    }
  }

  if (Object.keys(done).length) {
    if (full) done.predicted = await predictUpcoming();
    done.graded = (await gradeFinished()).evaluated;
    console.log('[SYNC]', JSON.stringify(done));
    // For the admin pages. The light version runs every minute of a match: too often to keep.
    const failed = Object.keys(done).filter(name => done[name] === 'failed');
    if (full) await recordApiCall('sync', !failed.length, Date.now() - start, JSON.stringify({ matches: done.matches, predicted: done.predicted, graded: done.graded, failed: failed.slice(0, 6) }));
    if (quota.resetAt !== resetAt) await setSetting('live:quota', quota);
  }
  return done;
}

/** Rate one league's teams and learn from every match they played, shots included. */
async function learnLeague(code) {
  const [csv, { rows }, stored] = await Promise.all([
    fetchResults(DIVISIONS[code], seasonCodes(2)),
    query(`SELECT f.match_date, h.external_id AS home, a.external_id AS away, f.home_goals, f.away_goals
           FROM fixtures f JOIN leagues l ON l.id = f.league_id
           JOIN teams h ON h.id = f.home_team_id JOIN teams a ON a.id = f.away_team_id
           WHERE l.code = $1 AND f.status = 'FINISHED'`, [code]),
    getSettings(`engine:${code}`),
  ]);
  const ours = rows.map(r => ({ day: dayOf(r.match_date), home: r.home, away: r.away, score: [r.home_goals, r.away_goals] }));
  const names = pairTeams(csv, ours, stored['']?.value.names);
  const played = csv.map(m => ({ ...m, goals: marketGoals(m.close) })).sort((a, b) => a.day - b.day);
  const form = emptyForm();
  await saveStats(names, played.map(m => ({ ...m, learned: m.goals && addMatch(form, m) })));
  await setSetting(`engine:${code}`, { ...fitRatings(played, dayOf(new Date())), form, names });
  return Object.keys(names).length;
}

/** Keep what happened in each match, and what the engine learned from it, for the match page. */
async function saveStats(names, played) {
  const ids = Object.fromEntries(Object.entries(names).map(([id, name]) => [name, id]));
  const rows = played.map(({ home, away, day, stats, learned }) => ({ home: ids[home], away: ids[away], day, stats: { ...stats, learned } }));
  await query(`
    UPDATE fixtures f SET stats = COALESCE(f.stats, '{}') || r.stats
    FROM jsonb_to_recordset($1::jsonb) AS r(home text, away text, day int, stats jsonb)
    JOIN teams h ON h.external_id = r.home JOIN teams a ON a.external_id = r.away
    WHERE f.home_team_id = h.id AND f.away_team_id = a.id AND f.status = 'FINISHED'
      -- their day is the local one
      AND f.match_date BETWEEN to_timestamp((r.day - 1) * 86400.0) AND to_timestamp((r.day + 2) * 86400.0)
      AND f.stats IS DISTINCT FROM COALESCE(f.stats, '{}') || r.stats
  `, [JSON.stringify(rows)]);
}

// ─── The live feed, when there is a key for it ──────────────────────

/** Which team of the feed is which of ours, worked out from the results of the last ten weeks. */
async function pairFeedTeams() {
  const since = new Date(Date.now() - 70 * DAY * 1000);
  const { rows } = await query(`
    SELECT l.code, f.match_date, h.external_id AS home, a.external_id AS away, f.home_goals, f.away_goals
    FROM fixtures f JOIN leagues l ON l.id = f.league_id
    JOIN teams h ON h.id = f.home_team_id JOIN teams a ON a.id = f.away_team_id
    WHERE f.status = 'FINISHED' AND f.match_date > $1`, [since]);
  let names = (await getSettings('live:teams'))['']?.value || {};
  for (const code of fd.LEAGUE_CODES) {
    const ours = rows.filter(r => r.code === code).map(r => ({ day: dayOf(r.match_date), home: r.home, away: r.away, score: [r.home_goals, r.away_goals] }));
    names = pairTeams(await fetchFinished(code, since), ours, names);
  }
  await setSetting('live:teams', names);
  return Object.keys(names).length;
}

/**
 * What the feed knows about the coming week. The last odds before kickoff know the most (line-ups, injuries), so
 * they are read again whenever the feed has new ones: every four hours, and every half hour on the last day.
 * Who is missing is asked every three hours, and at every run in the last hour, when the line-ups come out.
 */
async function saveComing() {
  const [{ rows }, pairs, before] = await Promise.all([
    query(`SELECT l.code, f.external_id AS id, h.external_id AS home, a.external_id AS away, f.match_date AS kickoff
           FROM fixtures f JOIN leagues l ON l.id = f.league_id
           JOIN teams h ON h.id = f.home_team_id JOIN teams a ON a.id = f.away_team_id
           WHERE f.status = 'SCHEDULED' AND f.match_date BETWEEN NOW() AND NOW() + INTERVAL '7 days'
             AND l.code = ANY($1)`, [Object.keys(DIVISIONS)]),
    getSettings('live:teams'), getSettings('engine:coming'),
  ]);
  const names = pairs['']?.value || {};
  const coming = Object.fromEntries(rows.map(m => [m.id, before['']?.value[m.id] || {}]));
  const errors = [];
  const note = (err) => { errors.push(err); };
  const events = {};
  await Promise.all([...new Set(rows.map(m => m.code))].map(async (code) => {
    for (const e of await fetchComing(code).catch(note) || []) events[`${e.home}|${e.away}`] = e.id;
  }));
  const due = (time) => !(time > Date.now());
  const ask = rows.filter(({ id, home, away }) => {
    const match = coming[id];
    match.event = events[`${names[home]}|${names[away]}`] ?? match.event;
    return match.event && (due(match.next) || due(match.list));
  });
  const asked = ask.length;
  // Five matches at a time: they allow 25 calls a second.
  while (ask.length) await Promise.all(ask.splice(0, 5).map(async ({ id, kickoff }) => {
    const match = coming[id];
    const [odds, missing] = await Promise.all([
      due(match.next) ? fetchOdds(match.event).catch(note) : {},
      due(match.list) ? fetchMissing(match.event).catch(note) : undefined,
    ]);
    Object.assign(match, odds);
    if (missing) await query(`UPDATE fixtures SET stats = jsonb_set(COALESCE(stats, '{}'), '{missing}', $2) WHERE external_id = $1`, [id, JSON.stringify(missing)]);
    if (missing !== undefined) match.list = Math.min(Date.now() + 3 * HOUR * 1000, Math.max(Date.now(), kickoff - HOUR * 1000));
  }));
  await setSetting('engine:coming', coming);
  if (errors.length) throw errors[0]; // what came in is saved, the rest is asked again
  return asked;
}

/** Keep the feed's clock and score beside the official ones; services/matchStore.js shows them while they are fresh. */
async function saveLive() {
  const names = (await getSettings('live:teams'))['']?.value || {};
  const ids = Object.fromEntries(Object.entries(names).map(([id, theirs]) => [theirs, id]));
  const rows = (await fetchLive()).map(({ home, away, live }) => ({ home: ids[home], away: ids[away], live })).filter(r => r.home && r.away);
  const { rowCount } = await query(`
    UPDATE fixtures f SET stats = jsonb_set(COALESCE(f.stats, '{}'), '{live}', COALESCE(f.stats->'live', '{}') || r.live)
    FROM jsonb_to_recordset($1::jsonb) AS r(home text, away text, live jsonb)
    JOIN teams h ON h.external_id = r.home JOIN teams a ON a.external_id = r.away
    WHERE f.home_team_id = h.id AND f.away_team_id = a.id AND f.status <> 'FINISHED'
      AND f.match_date BETWEEN NOW() - INTERVAL '1 day' AND NOW() + INTERVAL '1 hour'`, [JSON.stringify(rows)]);
  return rowCount;
}

/** Statistics and events of one match in play, at most once a minute however many people have it open. */
export async function syncLiveMatch(matchId) {
  if (!hasLiveFeed()) return;
  try {
    const { rows: [match] } = await query(`
      UPDATE fixtures SET stats = jsonb_set(stats, '{live,askedAt}', to_jsonb($2::bigint))
      WHERE external_id = $1 AND status <> 'FINISHED' AND stats->'live'->>'id' IS NOT NULL
        AND COALESCE((stats->'live'->>'askedAt')::bigint, 0) < $2::bigint - 55000
      RETURNING stats->'live'->>'id' AS id`, [matchId, Date.now()]);
    if (!match) return;
    await query(`UPDATE fixtures SET stats = jsonb_set(stats, '{live,details}', $2) WHERE external_id = $1 AND stats ? 'live'`,
      [matchId, JSON.stringify(await fetchDetails(match.id))]);
  } catch (err) {
    console.error(`[LIVE] ${matchId}:`, err.message); // the page still has the score and our chances
  }
}

/** Once a match is over, its full statistics replace the live ones. The results files confirm them days later. */
async function saveFinalDetails() {
  const { rows } = await query(`
    SELECT id, stats->'live'->>'id' AS feed_id FROM fixtures
    WHERE status = 'FINISHED' AND stats->'live'->>'id' IS NOT NULL AND match_date > NOW() - INTERVAL '2 days'
    ORDER BY match_date LIMIT 20`);
  const found = rows.length, errors = [];
  const save = async ({ id, feed_id }) => {
    const [details, missing] = await Promise.all([fetchDetails(feed_id), fetchMissing(feed_id).catch(() => null)]);
    await query(`UPDATE fixtures SET stats = stats - 'live' || $2::jsonb WHERE id = $1`, [id, JSON.stringify({ ...details, ...(missing && { missing }) })]);
  };
  while (rows.length) await Promise.all(rows.splice(0, 5).map(m => save(m).catch(err => errors.push(err))));
  if (errors.length) throw errors[0]; // the others are saved, this one is asked again
  return found;
}

/** This season's matches up to the last one we predict, by competition. Postponed ones are left out. */
async function thisSeason() {
  const { rows } = await query(`
    SELECT l.code, f.match_date, f.status, f.home_goals, f.away_goals, h.external_id AS home, a.external_id AS away
    FROM fixtures f JOIN leagues l ON l.id = f.league_id
    JOIN teams h ON h.id = f.home_team_id JOIN teams a ON a.id = f.away_team_id
    WHERE f.match_date BETWEEN make_date($1, 7, 1) AND NOW() + make_interval(days => $2)
      AND f.status IN ('FINISHED', 'SCHEDULED', 'IN_PLAY', 'PAUSED')`, [seasonYear(), PREDICT_DAYS]);
  return Map.groupBy(rows.map(({ code, match_date, status, home_goals, away_goals, home, away }) => (
    { code, day: dayOf(match_date), home, away, score: status === 'FINISHED' ? [home_goals, away_goals] : null })), m => m.code);
}

/**
 * Record a prediction for every league match of the next three weeks, and
 * update it when anything behind it moves. Nothing is written once a match
 * has kicked off: the last version before kickoff is the one that gets graded.
 * @returns {Promise<number>} predictions added or changed
 */
async function predictUpcoming() {
  const [engine, season, { rows: upcoming }] = await Promise.all([
    getSettings('engine:'),
    thisSeason(),
    query(`SELECT f.id, f.external_id, f.match_date, l.code, h.external_id AS home, a.external_id AS away,
                  h.short_name AS home_team, a.short_name AS away_team,
                  (SELECT p.features->'odds' FROM predictions p WHERE p.fixture_id = f.id AND p.features->>'odds' IS NOT NULL
                   ORDER BY p.created_at DESC LIMIT 1) AS odds
           FROM fixtures f JOIN leagues l ON l.id = f.league_id
           JOIN teams h ON h.id = f.home_team_id JOIN teams a ON a.id = f.away_team_id
           WHERE f.status = 'SCHEDULED' AND f.match_date BETWEEN NOW() AND NOW() + make_interval(days => $1)
             AND l.code = ANY($2)`, [PREDICT_DAYS, Object.keys(DIVISIONS)]),
  ]);
  const nights = {}; // team → days of its Champions League matches
  for (const { day, home, away } of season.get('CL') || []) for (const id of [home, away]) (nights[id] ||= []).push(day);
  const posted = new Map((engine.odds?.value || []).map(o => [`${o.div}|${o.home}|${o.away}`, o.pre]));

  const rows = [];
  for (const m of upcoming) {
    const rated = engine[m.code]?.value;
    if (!rated) continue;
    const day = dayOf(m.match_date), home = rated.names[m.home], away = rated.names[m.away];
    const fresh = engine.coming?.value[m.external_id];
    // The odds file covers a few days at a time: once a match had odds, keep them.
    const odds = fresh?.odds ? { odds: fresh.odds, ou: fresh.ou } : posted.get(`${DIVISIONS[m.code]}|${home}|${away}`) || m.odds;
    const now = situation({ day, home: m.home, away: m.away }, season.get(m.code), nights, PLACES[m.code]);
    const ratings = ratingGoals(rated, home, away);
    const call = predictClub(ratings, withForm(now, rated.form, { home, away, day }), odds && marketGoals(odds));
    const { probabilities, modelProbs, marketProbs, riskLevel, confidence } = describeCall(call);
    const edge = (k) => marketProbs && modelProbs[k] - marketProbs[k];
    rows.push({
      fixture_id: m.id, match_external_id: m.external_id, home_team: m.home_team, away_team: m.away_team, league_code: m.code,
      prob_home: probabilities.home, prob_draw: probabilities.draw, prob_away: probabilities.away,
      lambda_home: call.goals[0], lambda_away: call.goals[1],
      risk_level: riskLevel, confidence,
      odds_home: odds?.odds[0], odds_draw: odds?.odds[1], odds_away: odds?.odds[2],
      value_edge_home: edge('home'), value_edge_draw: edge('draw'), value_edge_away: edge('away'),
      features: { ...call, ratings, odds: odds || null, modelProbs, marketProbs },
    });
  }
  if (!rows.length) return 0;

  const cols = Object.keys(rows[0]).filter(c => c !== 'fixture_id');
  const list = (prefix) => cols.map(c => prefix + c).join(', ');
  const { rowCount } = await query(`
    INSERT INTO predictions AS p (fixture_id, model_version, ${list('')})
    SELECT f.id, $2, ${list('r.')}
    FROM jsonb_populate_recordset(NULL::predictions, $1::jsonb) r
    JOIN fixtures f ON f.id = r.fixture_id AND f.match_date > NOW()
    ON CONFLICT (fixture_id, model_version) DO UPDATE SET (${list('')}, created_at) = ROW(${list('EXCLUDED.')}, NOW())
    WHERE p.actual_result IS NULL AND (${list('p.')}) IS DISTINCT FROM (${list('EXCLUDED.')})
  `, [JSON.stringify(rows), CLUB_MODEL_VERSION]);
  return rowCount;
}
