// ─── MATCH STORE ────────────────────────────────────────────────────
// League matches, teams, tables and recorded predictions in our own database.
// jobs/leagueSync.js fills it and every page reads from it, so a visitor never
// spends a call on the match API.

import { query } from '../db/index.js';
import { deciderOf } from './resultService.js';
import { CLUB_MODEL_VERSION, describeCall, liveChances, minuteOf } from '../engine/clubModel.js';

const ROUNDS = {
  PLAYOFFS: 'Play-offs', LAST_16: 'Round of 16', QUARTER_FINALS: 'Quarter-finals',
  SEMI_FINALS: 'Semi-finals', FINAL: 'Final',
};

// ─── Writing ────────────────────────────────────────────────────────

/**
 * @param {Array} teams - normalised teams, each with the `code` of its league
 * @param {boolean} past - from a past season: must not move a team back to its old league
 */
async function saveTeams(teams, past = false) {
  // A club can play in its own league and in the Champions League: its own wins.
  await query(`
    INSERT INTO teams AS t (external_id, name, short_name, tla, logo_url, league_id)
    SELECT DISTINCT ON (r.id) r.id, r.name, r."shortName", r.tla, r.crest, l.id
    FROM jsonb_to_recordset($1::jsonb) AS r(id text, name text, "shortName" text, tla text, crest text, code text)
    JOIN leagues l ON l.code = r.code
    ORDER BY r.id, (r.code = 'CL')
    ON CONFLICT (external_id) DO UPDATE SET
      name = EXCLUDED.name, short_name = EXCLUDED.short_name, tla = EXCLUDED.tla, logo_url = EXCLUDED.logo_url,
      league_id = CASE WHEN $2 OR EXCLUDED.league_id = (SELECT id FROM leagues WHERE code = 'CL')
                       THEN t.league_id ELSE EXCLUDED.league_id END
  `, [JSON.stringify(teams), past]);
}

const MATCH_COLUMNS = {
  match_date: 'timestamptz', status: 'text', minute: 'int', matchday: 'int', stage: 'text', referee: 'text',
  home_goals: 'int', away_goals: 'int', ht_home: 'int', ht_away: 'int', ft_home_goals: 'int', ft_away_goals: 'int',
  decided_by: 'text', pen_home_goals: 'int', pen_away_goals: 'int', decided_winner: 'text',
};

/**
 * Save normalised matches. Unchanged rows are not rewritten.
 * @returns {Promise<number>} rows added or changed
 */
export async function saveMatches(matches, { past = false } = {}) {
  if (!matches.length) return 0;
  await saveTeams(matches.flatMap(m => [m.homeTeam, m.awayTeam].map(t => ({ ...t, code: m.league.code }))), past);

  const rows = matches.map((m) => {
    const end = m.status === 'FINISHED' ? deciderOf(m) : {};
    return {
      external_id: m.id, code: m.league.code, home: m.homeTeam.id, away: m.awayTeam.id,
      match_date: m.date, status: m.status, minute: parseInt(m.minute, 10) || null,
      matchday: m.matchday, stage: m.stage, referee: m.referee,
      home_goals: m.score.home, away_goals: m.score.away,
      ht_home: m.halfTime.home, ht_away: m.halfTime.away,
      ft_home_goals: m.fullTime.home, ft_away_goals: m.fullTime.away,
      decided_by: m.statusRaw === 'AWARDED' ? 'AWD' : end.decidedBy,
      pen_home_goals: end.penH, pen_away_goals: end.penA, decided_winner: end.winner,
    };
  });
  const cols = Object.keys(MATCH_COLUMNS);
  const list = (prefix, names = cols) => names.map(c => prefix + c).join(', ');
  const all = (prefix) => list(prefix, ['league_id', 'home_team_id', 'away_team_id', ...cols]);
  const { rowCount } = await query(`
    INSERT INTO fixtures AS f (external_id, ${all('')})
    SELECT r.external_id, l.id, h.id, a.id, ${list('r.')}
    FROM jsonb_to_recordset($1::jsonb) AS r(external_id text, code text, home text, away text,
         ${cols.map(c => `${c} ${MATCH_COLUMNS[c]}`).join(', ')})
    JOIN leagues l ON l.code = r.code
    JOIN teams h ON h.external_id = r.home
    JOIN teams a ON a.external_id = r.away
    ON CONFLICT (external_id) DO UPDATE SET (${all('')}) = ROW(${all('EXCLUDED.')})
    WHERE (${all('f.')}) IS DISTINCT FROM (${all('EXCLUDED.')})
      -- their answers can be a few minutes old: never reopen a finished match
      AND (f.status IS DISTINCT FROM 'FINISHED' OR EXCLUDED.status = 'FINISHED')
  `, [JSON.stringify(rows)]);
  return rowCount;
}

/** Save one league table. `table` rows carry a normalised `team`. */
export async function saveTable(code, season, table) {
  await saveTeams(table.map(r => ({ ...r.team, code })));
  const { rowCount } = await query(`
    INSERT INTO league_standings (league_id, team_id, season, rank, points, played, won, drawn, lost, goals_for, goals_against, goal_diff)
    SELECT l.id, t.id, $2, r.position, r.points, r."playedGames", r.won, r.draw, r.lost, r."goalsFor", r."goalsAgainst", r."goalDifference"
    FROM jsonb_to_recordset($3::jsonb) AS r(team jsonb, position int, points int, "playedGames" int, won int, draw int,
         lost int, "goalsFor" int, "goalsAgainst" int, "goalDifference" int)
    JOIN leagues l ON l.code = $1
    JOIN teams t ON t.external_id = r.team->>'id'
    ON CONFLICT (league_id, team_id, season) DO UPDATE SET
      (rank, points, played, won, drawn, lost, goals_for, goals_against, goal_diff) =
      ROW(EXCLUDED.rank, EXCLUDED.points, EXCLUDED.played, EXCLUDED.won, EXCLUDED.drawn, EXCLUDED.lost,
          EXCLUDED.goals_for, EXCLUDED.goals_against, EXCLUDED.goal_diff)
  `, [code, season, JSON.stringify(table)]);
  return rowCount;
}

// ─── Reading ────────────────────────────────────────────────────────

const round1 = (x) => Math.round(x * 10) / 10;

/** The recorded prediction, in the shape the pages use. Its headline numbers are the stored ones. */
function recordedCall(r) {
  if (r.prob_home == null) return null;
  const { goals, own, market, effects, corrections, odds } = r.features;
  const call = describeCall(r.features);
  const { modelProbs: ours, marketProbs: theirs } = call;
  return {
    ...call,
    probabilities: { home: r.prob_home, draw: r.prob_draw, away: r.prob_away },
    goals, own, market, effects, corrections,
    // Where our own numbers, before the odds come in, differ from the bookmakers'.
    valueEdges: theirs && Object.fromEntries(Object.keys(theirs).map(k => [k, round1(ours[k] - theirs[k])])),
    odds: odds || null,
    locked: r.match_date <= new Date(),
    lockedAt: r.recorded_at,
  };
}

/** A match in play: the clock, and the chances as they stand. `feed`: what services/bsd.js last said about it. */
function liveOf(r, feed) {
  const minute = feed?.minute === null ? null : minuteOf({ status: r.status, minute: feed?.minute || r.minute, date: r.match_date });
  return {
    minute,
    label: feed?.label || (r.status === 'PAUSED' ? 'Half time' : r.minute ? `${minute}'` : `About ${minute}'`),
    chances: minute === null || r.prob_home == null ? null
      : liveChances({ goals: r.features.goals, score: [r.home_goals ?? 0, r.away_goals ?? 0], minute, reds: r.stats?.reds }),
  };
}

const FEED_FRESH = 3 * 60000;

function toMatch(row) {
  // The live feed is minutes ahead of the official source, which alone opens and closes a match in the database.
  const said = row.stats?.live;
  const feed = row.status !== 'FINISHED' && said?.at > Date.now() - FEED_FRESH ? said : null;
  const r = feed
    ? { ...row, status: feed.paused ? 'PAUSED' : 'IN_PLAY', home_goals: feed.score[0], away_goals: feed.score[1],
      stats: row.stats.missing ? { ...feed.details, missing: row.stats.missing } : feed.details }
    : row;
  const team = (side) => ({
    id: r[side + '_id'], name: r[side + '_short'] || r[side + '_name'], fullName: r[side + '_name'],
    tla: r[side + '_tla'], crest: r[side + '_crest'],
  });
  return {
    id: r.external_id,
    date: r.match_date,
    status: r.status,
    live: ['IN_PLAY', 'PAUSED'].includes(r.status) ? liveOf(r, feed) : null,
    matchday: r.matchday,
    stage: ROUNDS[r.stage] || (r.matchday ? `Matchday ${r.matchday}` : ''),
    league: { code: r.code, name: r.league, country: r.country },
    homeTeam: team('h'),
    awayTeam: team('a'),
    score: { home: r.home_goals, away: r.away_goals },
    halfTime: { home: r.ht_home, away: r.ht_away },
    fullTime: { home: r.ft_home_goals, away: r.ft_away_goals }, // after 90 minutes
    duration: { AET: 'EXTRA_TIME', PEN: 'PENALTY_SHOOTOUT' }[r.decided_by] || 'REGULAR',
    awarded: r.decided_by === 'AWD', // decided off the pitch: never graded
    winner: r.decided_winner ? `${r.decided_winner}_TEAM` : null,
    penalty: r.pen_home_goals == null ? null : { home: r.pen_home_goals, away: r.pen_away_goals },
    stats: r.stats, // from jobs/leagueSync.js: the live feed's at once, the results files' one to three days after the match
    probability: recordedCall(r),
  };
}

/**
 * Matches with their recorded prediction, oldest first unless `newestFirst`.
 * Postponed matches, and ones still open long after kickoff, are left out
 * unless asked for by id.
 */
export async function getMatches({ id, from, to, code, teamId, opponentId, status, newestFirst = false, limit = 400 } = {}) {
  const params = [CLUB_MODEL_VERSION, limit];
  const where = [];
  const add = (sql, value) => { params.push(value); where.push(sql.replaceAll('?', `$${params.length}`)); };
  if (id) add('f.external_id = ?', id);
  else where.push(`(f.status = 'FINISHED' OR f.status IN ('SCHEDULED', 'IN_PLAY', 'PAUSED') AND f.match_date > NOW() - INTERVAL '4 hours')`);
  if (from) add('f.match_date >= ?', from);
  if (to) add('f.match_date < ?', to);
  if (code) add('l.code = ?', code);
  if (status) add('f.status = ANY(?)', status);
  if (teamId) add('? IN (h.external_id, a.external_id)', teamId);
  if (opponentId) add('? IN (h.external_id, a.external_id)', opponentId);

  const side = (t) => `${t}.external_id AS ${t}_id, ${t}.name AS ${t}_name, ${t}.short_name AS ${t}_short, ${t}.tla AS ${t}_tla, ${t}.logo_url AS ${t}_crest`;
  const { rows } = await query(`
    SELECT f.*, l.code, l.name AS league, l.country, ${side('h')}, ${side('a')},
           p.prob_home, p.prob_draw, p.prob_away, p.features, p.created_at AS recorded_at
    FROM fixtures f
    JOIN leagues l ON l.id = f.league_id
    JOIN teams h ON h.id = f.home_team_id
    JOIN teams a ON a.id = f.away_team_id
    LEFT JOIN predictions p ON p.fixture_id = f.id AND p.model_version = $1 AND p.created_at < f.match_date
    WHERE ${where.join(' AND ')}
    ORDER BY f.match_date ${newestFirst ? 'DESC' : 'ASC'}, f.id
    LIMIT $2
  `, params);
  return rows.map(toMatch);
}

/** Every club we follow, with the league it plays in. */
export async function getTeams() {
  const { rows } = await query(`
    SELECT t.external_id AS id, t.short_name AS name, t.name AS "fullName", t.tla, t.logo_url AS crest, l.name AS league
    FROM teams t JOIN leagues l ON l.id = t.league_id WHERE t.external_id LIKE 'fd_t_%'`);
  return rows;
}

/** Current table of a league, with each team's last five league results (newest first). */
export async function getTable(code) {
  const { rows } = await query(`
    WITH standing AS (
      SELECT s.* FROM league_standings s JOIN leagues l ON l.id = s.league_id
      WHERE l.code = $1 AND s.season = (SELECT MAX(season) FROM league_standings WHERE league_id = l.id)
    )
    SELECT s.rank, s.played, s.won, s.drawn, s.lost, s.goals_for AS "goalsFor", s.goals_against AS "goalsAgainst",
           s.goal_diff AS "goalDiff", s.points, t.external_id AS id, t.short_name AS name, t.tla, t.logo_url AS crest,
           (SELECT string_agg(CASE WHEN diff > 0 THEN 'W' WHEN diff = 0 THEN 'D' ELSE 'L' END, '' ORDER BY match_date DESC)
              FROM (SELECT f.match_date, (f.home_goals - f.away_goals) * (CASE WHEN f.home_team_id = s.team_id THEN 1 ELSE -1 END) AS diff
                      FROM fixtures f
                     WHERE f.league_id = s.league_id AND f.status = 'FINISHED' AND s.team_id IN (f.home_team_id, f.away_team_id)
                     ORDER BY f.match_date DESC LIMIT LEAST(5, s.played)) recent) AS form
    FROM standing s JOIN teams t ON t.id = s.team_id
    ORDER BY s.rank
  `, [code]);
  return rows;
}

/** A team's record over the given matches (newest first). */
export function recordOf(teamId, matches) {
  const r = { played: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, cleanSheets: 0, form: '' };
  for (const m of matches) {
    const [scored, conceded] = m.homeTeam.id === teamId ? [m.score.home, m.score.away] : [m.score.away, m.score.home];
    const result = scored > conceded ? 'W' : scored < conceded ? 'L' : 'D';
    r.played++;
    r[{ W: 'wins', D: 'draws', L: 'losses' }[result]]++;
    r.goalsFor += scored;
    r.goalsAgainst += conceded;
    if (!conceded) r.cleanSheets++;
    if (r.form.length < 5) r.form += result;
  }
  if (!r.played) return null;
  return {
    ...r,
    winRate: Math.round(100 * r.wins / r.played),
    avgGoalsFor: round1(r.goalsFor / r.played),
    avgGoalsAgainst: round1(r.goalsAgainst / r.played),
  };
}
