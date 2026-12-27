// The public record, end to end: sync → predict → kickoff → grade.
// Needs an empty Postgres it may wipe:
//   TEST_DATABASE_URL=postgresql://... node --test tests/leagueSync.test.js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import express from 'express';

const url = process.env.TEST_DATABASE_URL;
const options = { skip: !url && 'TEST_DATABASE_URL is not set' };
const HOUR = 3600000;

let db, syncLeagues, syncLiveMatch, getMatches, getTable, CLUB_MODEL_VERSION, matches, odds, requests, stuck, feed, atOnce = 0, most = 0;

const team = (id) => ({ id: 90000 + id, name: `Team ${id} FC`, shortName: `Team ${id}`, tla: `T${id}`, crest: null });
const match = (id, home, away, kickoff, status = 'TIMED', score = null, code = 'PL') => ({
  id, utcDate: new Date(kickoff).toISOString(), status, matchday: 1, stage: 'REGULAR_SEASON',
  competition: { code, name: code }, area: { name: 'England' },
  homeTeam: team(home), awayTeam: team(away),
  score: { duration: 'REGULAR', winner: null, fullTime: { home: score?.[0] ?? null, away: score?.[1] ?? null }, halfTime: {} },
});

// Everything the job downloads.
const adapter = async (config) => {
  const path = (config.baseURL || '') + config.url;
  requests.push(path + JSON.stringify(config.params || {}));
  if (stuck && path.endsWith('/standings')) { stuck(); return new Promise(() => {}); }
  if (config.baseURL?.includes('bzzoiro')) {
    assert.equal(config.headers.Authorization, 'Token test');
    most = Math.max(most, ++atOnce);
    await new Promise((r) => setTimeout(r, 2));
    atOnce--;
    const data = feed[config.url] || feed[`${config.url}?${config.params?.status}`];
    if (!data) throw Object.assign(new Error('Not found'), { response: { status: 404 } });
    return { status: 200, statusText: 'OK', data, headers: { ratelimit: '"football";r=7213;t=52800', 'ratelimit-policy': '"football";q=7500;w=86400' }, config, request: {} };
  }
  let data = { matches: [] };
  if (path.endsWith('/fixtures.csv')) data = odds;
  else if (path.endsWith('.csv')) data = path.includes('E0') ? results : 'Div,Date,HomeTeam,AwayTeam\n';
  else if (path.endsWith('/standings')) data = { season: { startDate: '2026-08-01' }, standings: [{ type: 'TOTAL', table: [] }] };
  else if (path.endsWith('v4/matches')) data = { matches };
  return { status: 200, statusText: 'OK', data, headers: { 'x-requests-available-minute': '9' }, config, request: {} };
};

// Three earlier rounds, so their team names can be paired with our ids.
const day = (n) => new Date(Date.now() - n * 24 * HOUR);
const csvDate = (d) => d.toISOString().slice(0, 10).split('-').reverse().join('/');
const past = [40, 33, 26].map((n, i) => ({ n, a: [i + 1, 0], b: [0, i + 2] }));
// Beta lost all three, but had the better chances every time.
let results = ['Div,Date,HomeTeam,AwayTeam,FTHG,FTAG,HTHG,HTAG,HST,AST,HR,AR,HxG,AxG,AvgH,AvgD,AvgA,Avg>2.5,Avg<2.5',
  ...past.flatMap(({ n, a, b }) => [
    `E0,${csvDate(day(n))},Alpha,Beta,${a},0,0,3,8,0,0,0.6,2.2,1.5,4.2,6.5,1.8,2.0`,
    `E0,${csvDate(day(n))},Gamma,Delta,${b},0,0,4,5,0,0,1.1,1.4,3.1,3.3,2.3,2.0,1.8`]),
].join('\n');

const due = () => db.query(`UPDATE engine_settings SET updated_at = NOW() - INTERVAL '1 year' WHERE key LIKE 'sync:%'`);
const sync = async (options) => { await due(); return syncLeagues(options); };
const call = async (id) => (await getMatches({ id: `fd_${id}` }))[0].probability;
const graded = async () => (await db.query('SELECT match_external_id AS id, actual_outcome AS outcome, brier_score AS brier FROM model_performance ORDER BY 1')).rows;

before(async () => {
  if (!url) return;
  process.env.DATABASE_URL = url;
  db = await import('../db/index.js');
  const fd = await import('../services/footballdata.js');
  axios.defaults.adapter = fd.client.defaults.adapter = adapter;
  ({ syncLeagues, syncLiveMatch } = await import('../jobs/leagueSync.js'));
  ({ getMatches, getTable } = await import('../services/matchStore.js'));
  ({ CLUB_MODEL_VERSION } = await import('../engine/clubModel.js'));
  await db.initDb();
  await db.query('TRUNCATE fixtures, teams, predictions, model_performance, model_runs, league_standings, market_predictions RESTART IDENTITY CASCADE');
  await db.query(`DELETE FROM engine_settings WHERE key LIKE 'sync:%' OR key LIKE 'engine:%' OR key LIKE 'live:%'`);
  requests = [];
  odds = `Div,Date,HomeTeam,AwayTeam,AvgH,AvgD,AvgA,Avg>2.5,Avg<2.5\nE0,${csvDate(new Date())},Alpha,Beta,1.4,4.8,8,1.7,2.1`;
  matches = [
    ...past.flatMap(({ n, a, b }, i) => [match(10 + i, 1, 2, day(n), 'FINISHED', a), match(20 + i, 3, 4, day(n), 'FINISHED', b)]),
    match(1, 1, 2, Date.now() + HOUR), match(2, 3, 4, Date.now() + HOUR),
    match(30, 3, 5, day(2), 'FINISHED', [1, 1], 'CL'),
  ];
});
after(async () => { if (url) await db.closeDb(); });

test('records a prediction before kickoff, with odds when they are out', options, async () => {
  await sync();
  const [strong, open] = [await call(1), await call(2)];
  assert.ok(strong.probabilities.home > 55 && strong.marketProbs && strong.valueEdges);
  assert.ok(open.probabilities.away > open.probabilities.home && open.marketProbs === null);
  assert.equal(strong.locked, false);
});

test('a prediction carries what moved it: chances from the files, dates from every competition', options, async () => {
  const effect = async (id, key, side) => (await call(id)).effects.find(e => e.key === key && e.side === side)?.effect;
  assert.ok(await effect(1, 'chances', 'away') > 0 && await effect(1, 'chances', 'home') < 0); // Beta makes more than it scores
  assert.ok(await effect(2, 'europe', 'home') < 0); // Team 3 played in the Champions League two days ago
  assert.equal(await effect(2, 'europe', 'away'), undefined);
  const [m] = await getMatches({ id: 'fd_10' });
  assert.deepEqual([m.stats.xg, m.stats.shots, m.stats.reds], [[0.6, 2.2], [3, 8], [0, 0]]);
  assert.ok(m.stats.learned.away.chances > 0 && m.stats.learned.home.leaky > 0);
});

test('two calls at once do the work once', options, async () => {
  await due();
  requests = [];
  await Promise.all([syncLeagues(), syncLeagues()]);
  assert.ok(requests.length > 0);
  assert.equal(new Set(requests).size, requests.length);
  requests = [];
  assert.deepEqual(await syncLeagues(), {});
  assert.deepEqual(requests, []);
});

test('a step that was cut off is due again after five minutes, a finished one is not', options, async () => {
  await due();
  await new Promise((resolve) => { stuck = resolve; syncLeagues(); }); // the function dies waiting for a table
  stuck = null;
  await db.query(`UPDATE engine_settings SET updated_at = updated_at - INTERVAL '5 minutes' WHERE key LIKE 'sync:%'`);
  requests = [];
  await syncLeagues();
  assert.ok(requests.some(r => r.endsWith('/PL/standings{}')));
  assert.ok(!requests.some(r => r.endsWith('/PL/matches{}')));
});

test('odds that disappear are kept, nothing is rewritten when nothing moved', options, async () => {
  const before = await call(1);
  odds = 'Div,Date,HomeTeam,AwayTeam,AvgH,AvgD,AvgA,Avg>2.5,Avg<2.5\n';
  assert.equal((await sync()).predicted, 0);
  assert.deepEqual(await call(1), before);
});

test('after kickoff the prediction is final, whatever the odds do', options, async () => {
  const before = await call(1);
  // The clock moves to ten minutes after kickoff.
  await db.query(`UPDATE predictions SET created_at = created_at - INTERVAL '2 hours'`);
  matches[6] = match(1, 1, 2, Date.now() - HOUR / 6, 'IN_PLAY', [0, 1]);
  matches[7] = match(2, 3, 4, Date.now() - HOUR / 6, 'IN_PLAY', [0, 0]);
  odds = `Div,Date,HomeTeam,AwayTeam,AvgH,AvgD,AvgA,Avg>2.5,Avg<2.5\nE0,${csvDate(new Date())},Alpha,Beta,9,5,1.3,1.7,2.1`;
  assert.equal((await sync()).predicted, 0);
  const now = await call(1);
  assert.deepEqual(now.probabilities, before.probabilities);
  assert.equal(now.locked, true);
  assert.deepEqual(await graded(), []);
  // In play the match also carries the chances as they stand: 0-1 down after eleven minutes.
  const [{ live }] = await getMatches({ id: 'fd_1' });
  assert.deepEqual([live.minute, live.label], [11, "About 11'"]);
  assert.ok(live.chances.home < now.probabilities.home - 15 && live.chances.away > now.probabilities.away + 10);
});

test('grades a finished match once, and again if the score is corrected', options, async () => {
  matches[6] = match(1, 1, 2, Date.now() - 2 * HOUR, 'FINISHED', [0, 1]);
  await db.query(`UPDATE predictions SET created_at = created_at - INTERVAL '2 hours'`);
  assert.equal((await sync({ full: false })).graded, 1);
  assert.equal((await sync()).graded, 0);
  const p = (await call(1)).probabilities;
  const brier = (y) => ((p.home / 100 - y[0]) ** 2 + (p.draw / 100 - y[1]) ** 2 + (p.away / 100 - y[2]) ** 2) / 3;
  let [row, ...rest] = await graded();
  assert.deepEqual([row.id, row.outcome, rest.length], ['fd_1', 'AWAY', 0]);
  assert.ok(Math.abs(row.brier - brier([0, 0, 1])) < 1e-4);

  matches[6] = match(1, 1, 2, Date.now() - 2 * HOUR, 'FINISHED', [2, 1]);
  assert.equal((await sync()).graded, 1);
  [row, ...rest] = await graded();
  assert.deepEqual([row.outcome, rest.length], ['HOME', 0]);
  assert.ok(Math.abs(row.brier - brier([1, 0, 0])) < 1e-4);
});

test('an old answer cannot reopen a finished match; an awarded one is not graded', options, async () => {
  matches[6] = match(1, 1, 2, Date.now() - 2 * HOUR, 'IN_PLAY', [0, 1]);
  matches[7] = match(2, 3, 4, Date.now() - 2 * HOUR, 'AWARDED', [3, 0]);
  assert.equal((await sync()).graded, 0);
  const [m] = await getMatches({ id: 'fd_1' });
  assert.deepEqual([m.status, m.score], ['FINISHED', { home: 2, away: 1 }]);
  assert.deepEqual((await graded()).map(r => r.id), ['fd_1']);
});

test('a prediction that was not stored before kickoff never shows or counts', options, async () => {
  matches.push(match(3, 2, 1, Date.now() - 3 * HOUR, 'FINISHED', [1, 1]));
  await sync();
  await db.query(`INSERT INTO predictions (fixture_id, match_external_id, model_version, prob_home, prob_draw, prob_away, features)
    SELECT id, external_id, $1, 0, 100, 0, '{"goals":[1,1],"own":[1,1],"market":null,"effects":[]}' FROM fixtures WHERE external_id = 'fd_3'`, [CLUB_MODEL_VERSION]);
  // Nor does one from a model the site no longer uses, however early it was stored.
  await db.query(`INSERT INTO predictions (fixture_id, match_external_id, model_version, prob_home, prob_draw, prob_away, created_at)
    SELECT id, external_id, 'hybrid-dc-v2', 38.4, 28, 33.6, NOW() - INTERVAL '1 day' FROM fixtures WHERE external_id = 'fd_3'`);
  assert.equal((await sync()).graded, 0);
  assert.equal(await call(3), null);
  assert.ok(!(await graded()).some(g => g.id === 'fd_3'));
});

test('the match page: past meetings, odds beside our numbers, verdict', options, async () => {
  const app = express();
  for (const name of ['analysis', 'odds', 'fixtures', 'results']) app.use('/' + name, (await import(`../routes/${name}.js`)).default);
  const server = app.listen(0);
  const get = async (path) => { const res = await fetch(`http://localhost:${server.address().port}/${path}`); return { code: res.status, ...await res.json() }; };
  try {
    odds = `Div,Date,HomeTeam,AwayTeam,AvgH,AvgD,AvgA,Avg>2.5,Avg<2.5\nE0,${csvDate(new Date())},Beta,Alpha,8,4.8,1.4,1.7,2.1`;
    matches.push(match(4, 2, 1, Date.now() + HOUR), match(5, 4, 3, Date.now() + HOUR, 'POSTPONED'));
    await sync();

    // Team 1 won four of the five earlier meetings and drew one, whoever was at home.
    const next = await get('analysis/fd_4');
    const { totalMatches, homeWins, draws, awayWins } = next.h2h;
    assert.deepEqual([totalMatches, homeWins, draws, awayWins], [5, 0, 1, 4]);
    assert.equal(next.awayStats.form, 'WDWWW');
    assert.equal(next.ai.verdict.slice(0, 6), 'Team 2');
    const { start, moves, own } = next.probability.why;
    assert.ok(moves.length && Math.abs(moves.reduce((sum, m) => sum + m.points, start) - own) < 0.01);
    // What became of the last prediction we made for each side.
    assert.deepEqual([next.lastTime.away.match.id, next.lastTime.away.chance, next.lastTime.away.kind], ['fd_1', Math.round((await call(1)).probabilities.home), 'waiting']);
    assert.equal((await get('analysis/fd_5')).status, undefined);

    const [result, goals] = (await get('odds/fd_4/markets')).data;
    assert.deepEqual(result.outcomes.map(o => o.odds), [8, 4.8, 1.4]);
    assert.ok(Math.abs(result.outcomes.reduce((sum, o) => sum + o.market_probability, 0) - 1) < 0.001);
    assert.equal(goals.outcomes[0].model_probability, next.probability.overUnder.over25 / 100);

    // The verdict uses the numbers from before kickoff and agrees with the grade.
    const done = await get('analysis/fd_1');
    assert.deepEqual([done.verdict.actualOutcome, done.verdict.outcomeCorrect, done.verdict.inLedger], ['HOME', true, true]);
    assert.equal(done.verdict.brier, (await graded())[0].brier);
    assert.equal(done.verdict.review.kind, 'waiting');
    assert.equal((await get('results/recent')).data[0].review, done.verdict.review.title);
    // Once the results file has the match, the page says why it went that way, and the engine has learned from it.
    results += `\nE0,${csvDate(day(0))},Alpha,Beta,2,1,0,0,2,9,1,0,0.7,2.4,1.5,4.2,6.5,1.8,2.0`;
    await sync();
    const reviewed = (await get('analysis/fd_1')).verdict.review;
    assert.equal(reviewed.kind, 'lucky');
    assert.match(reviewed.reasons.join(' '), /Team 1 finished with ten men/);
    assert.ok(reviewed.learned.length);

    // The public file holds every recorded prediction: played matches with their score, the others without.
    const [names, ...lines] = (await (await fetch(`http://localhost:${server.address().port}/results/ledger.csv`)).text()).trim().split('\n').map(line => line.split(','));
    assert.equal(lines.length, Number((await db.query(`SELECT count(*) FROM predictions WHERE model_version = $1`, [CLUB_MODEL_VERSION])).rows[0].count));
    const ending = (id) => lines.find(line => line[0] === id).slice(names.indexOf('home_goals'));
    assert.deepEqual(ending('fd_1'), ['2', '1', String(done.verdict.brier)]);
    assert.deepEqual(ending('fd_4'), ['', '', '']);
    assert.equal((await get('analysis/fd_2')).verdict, undefined); // awarded
    assert.equal((await get('analysis/fd_3')).verdict, undefined); // nothing recorded before kickoff
    assert.equal((await get('fixtures/fd_999')).code, 404);
  } finally { server.close(); }
});

test('a table row carries the last league results, newest first', options, async () => {
  await db.query(`INSERT INTO league_standings (league_id, team_id, season, rank, points, played, won, drawn, lost, goals_for, goals_against, goal_diff)
    SELECT l.id, t.id, 2026, 1, 13, 5, 4, 1, 0, 9, 2, 7 FROM leagues l, teams t WHERE l.code = 'PL' AND t.external_id = 'fd_t_90001'`);
  const [row] = await getTable('PL');
  assert.deepEqual([row.name, row.form, row.points], ['Team 1', 'WDWWW', 13]);
});

// ─── The live feed (services/bsd.js), shapes as in its documentation ─

const side = (possession, attempts, shots, corners, xg, reds = null) => ({
  ball_possession: possession, total_shots: attempts, shots_on_target: shots, corner_kicks: corners, red_cards: reds, xg: { actual: xg, estimated: false },
});
const line = (type, minute, team, player, score, added = null) => (
  { id: `${type}${minute}`, period: minute > 45 ? 2 : 1, minute, added_time: added, type, team, player: { id: 1, name: player }, related_player: null, text: '', score });
const live = (more) => ({ id: 7001, league_id: 1, home_team_id: 501, away_team_id: 502, event_date: new Date().toISOString(),
  status: 'inprogress', period: '2nd_half', current_minute: 16, period_started_at: new Date(Date.now() - 15.5 * 60000).toISOString(),
  home_score: 1, away_score: 0, extra_time_score: null, penalty_shootout: null, ...more });
const inFeed = async () => (await getMatches({ id: 'fd_40' }))[0];
const finished = (n, [h, a]) => ({ id: n, home_team_id: 501, away_team_id: 502, event_date: day(n).toISOString(), status: 'finished', home_score: h, away_score: a });

test('odds from the live feed are read again until kickoff, and go before the ones in the file', options, async () => {
  process.env.BSD_API_KEY = 'test';
  const prices = (home_win, draw, away_win, next, more) => ({ event_id: 7001, next_update_at: new Date(next).toISOString(),
    odds: { home_win, draw, away_win, over_25_goals: 1.7, under_25_goals: 2.1, ...more } });
  const asked = () => requests.filter(r => r.includes('7001/odds')).length;
  feed = {
    // Their team ids are paired with ours through the results of matches both have.
    'events/?finished': { count: 3, results: past.map(({ n, a }) => finished(n, a)) },
    'events/?notstarted': { count: 2, results: [{ id: 7001, home_team_id: 501, away_team_id: 502 }, { id: 7003, home_team_id: 901, away_team_id: 902 }] },
    'events/7001/odds/': prices(3.2, 3.4, 2.3, Date.now() + HOUR),
  };
  odds = `Div,Date,HomeTeam,AwayTeam,AvgH,AvgD,AvgA,Avg>2.5,Avg<2.5\nE0,${csvDate(new Date())},Alpha,Beta,1.4,4.8,8,1.7,2.1`;
  matches = [...matches.slice(0, 6), match(50, 1, 2, Date.now() + HOUR), match(51, 3, 4, Date.now() + HOUR)];
  requests = [];
  await sync();
  let m = await call(50);
  assert.deepEqual([m.odds, asked()], [{ odds: [3.2, 3.4, 2.3], ou: [1.7, 2.1] }, 1]);
  assert.ok(m.marketProbs.away > m.marketProbs.home);
  assert.equal((await call(51)).marketProbs, null); // not in the feed, not in the file

  feed['events/7001/odds/'] = prices(2.6, 3.4, 2.7, Date.now() - 1);
  await sync();
  assert.deepEqual([(await call(50)).odds.odds[0], asked()], [3.2, 1]); // the feed has not read them again yet
  await db.query(`UPDATE engine_settings SET value = jsonb_set(value, '{fd_50,next}', '0') WHERE key = 'engine:coming'`);
  await sync();
  assert.deepEqual([(await call(50)).odds.odds[0], asked()], [2.6, 2]);

  // Prices that can't be right, and none at all: the last good ones stay.
  for (const bad of [prices(1.01, 1.01, 1.01, 0), prices(9, 9, 9, 0), prices(null, null, null, 0)]) {
    feed['events/7001/odds/'] = bad;
    await sync();
    assert.equal((await call(50)).odds.odds[0], 2.6);
  }
  feed['events/7001/odds/'] = prices(2.5, 3.4, 2.8, 0, { over_25_goals: null });
  await sync();
  assert.deepEqual((await call(50)).odds, { odds: [2.5, 3.4, 2.8], ou: null });
  feed = {};
  const done = await sync();
  assert.deepEqual([done['live:coming'], (await call(50)).odds.odds[0]], ['failed', 2.5]);
  delete process.env.BSD_API_KEY;
});

test('who is missing: ordinary injuries and suspensions, asked every few hours and again when the line-ups are out', options, async () => {
  process.env.BSD_API_KEY = 'test';
  matches[6] = match(50, 1, 2, Date.now() + 5 * HOUR);
  let ids = 10;
  const out = (name, status, reason) => ({ id: ids++, name, short_name: name, status, reason });
  const lists = { event_id: 7001, lineup_status: 'predicted', lineups: {}, unavailable_players: {
    home: [out('A. Stach', 'injured', 'ACL Knee Injury'), out('J. Gomes', 'injured', 'red_card_suspension'), out('B. Doe', 'suspended', ''), out('G. Doe', 'injured', 'Knock Injury')],
    away: [out('C. Doe', 'injured', 'Doping violation'), out('D. Doe', 'injured', 'Heart Problems'), out('E. Doe', 'injured', 'Unknown'), out('F. Doe', 'injured', 'Achilles Tendon Rupture')],
  } };
  feed = {
    'events/?notstarted': { count: 1, results: [{ id: 7001, home_team_id: 501, away_team_id: 502 }] },
    'events/7001/odds/': { event_id: 7001, odds: {}, next_update_at: null },
    'events/7001/lineups/': { event_id: 7001, lineup_status: 'unavailable', lineups: null, unavailable_players: null },
  };
  const missing = async () => (await getMatches({ id: 'fd_50' }))[0].stats?.missing;
  const later = () => db.query(`UPDATE engine_settings SET value = jsonb_set(value, '{fd_50,list}', '0') WHERE key = 'engine:coming'`);
  await sync();
  assert.equal(await missing(), undefined); // too early to know
  feed['events/7001/lineups/'] = lists;
  requests = [];
  await sync();
  assert.ok(!requests.some(r => r.includes('/lineups')));
  await later();
  await sync();
  const { home, away, final } = await missing();
  assert.equal(final, false);
  assert.deepEqual(home, [{ name: 'A. Stach', why: 'ACL knee injury' }, { name: 'J. Gomes', why: 'suspended' }, { name: 'B. Doe', why: 'suspended' }, { name: 'G. Doe', why: 'knock' }]);
  assert.deepEqual(away.map(p => p.why), [null, null, null, 'Achilles tendon rupture']); // some reasons are nobody's business
  delete feed['events/7001/lineups/'];
  await later();
  await sync();
  assert.equal((await missing()).home.length, 4); // the feed fails, the list stays

  // About one in six of the players listed makes the squad after all.
  const player = (id) => ({ id, name: 'X' });
  matches[6] = match(50, 1, 2, Date.now() + HOUR / 2);
  feed['events/7001/lineups/'] = { ...lists, lineup_status: 'confirmed', lineups: { home: { players: [player(10), player(null)], substitutes: [player(13)] }, away: null } };
  await later();
  await sync();
  const known = await missing();
  assert.deepEqual([known.final, known.home.map(p => p.name), known.away.length], [true, ['J. Gomes', 'B. Doe'], 4]);
  requests = [];
  await sync();
  assert.ok(requests.some(r => r.includes('/lineups')));
  delete process.env.BSD_API_KEY;
});

test('the live feed: scores by the minute, statistics and events', options, async () => {
  process.env.BSD_API_KEY = 'test';
  feed = {
    'events/?finished': { count: 3, results: past.map(({ n, a }) => finished(n, a)) },
    'events/live/': { count: 2, events: [live(), live({ id: 7002, home_team_id: 901, away_team_id: 902 })] },
    'events/7001/stats/': { event_id: 7001, stats: { home: side(61, 12, 5, 6, 1.42), away: side(39, 4, 1, 2, 0.31) } }, // the red card is not counted yet
    'events/7001/commentary/': { event_id: 7001, commentary: [
      line('corner', 9, 'home', null), line('goal', 23, 'home', 'B. Saka', { home: 1, away: 0 }), line('red_card', 52, 'away', 'M. Doe'),
      { ...line('red_card', 55, 'home'), player: { id: null, name: 'A. Coach' } },
    ] },
  };
  // The official source has not even noticed the kickoff.
  matches = [...matches.slice(0, 6), match(40, 1, 2, Date.now() - 1.3 * HOUR)];
  await sync(); // the match is in the database long before it starts
  const missing = { home: [{ name: 'A. Stach', why: 'knock' }], away: [] };
  await db.query(`UPDATE fixtures SET stats = $1 WHERE external_id = 'fd_40'`, [{ missing }]);
  await sync({ full: false });

  let m = await inFeed();
  assert.deepEqual([m.status, m.score, m.live.label, m.live.minute], ['IN_PLAY', { home: 1, away: 0 }, "61'", 61]);
  assert.deepEqual(m.stats, { missing });
  await Promise.all([syncLiveMatch('fd_40'), syncLiveMatch('fd_40')]);
  assert.equal(requests.filter(r => r.includes('7001/stats')).length, 1); // however many people watch
  m = await inFeed();
  assert.deepEqual([m.stats.possession, m.stats.shots, m.stats.xg, m.stats.reds, m.stats.missing], [[61, 39], [5, 1], [1.42, 0.31], [0, 1], missing]);
  assert.deepEqual(m.stats.events.map(e => [e.type, e.side, e.minute, e.player]), [['goal', 'home', "23'", 'B. Saka'], ['red_card', 'away', "52'", 'M. Doe']]);
});

test('the live feed: half time, added time, extra time and the final whistle', options, async () => {
  const as = async (more) => { feed['events/live/'].events = [live(more)]; await sync({ full: false }); return inFeed(); };
  let m = await as({ period: 'halftime', period_started_at: null });
  assert.deepEqual([m.status, m.live.label, m.live.minute], ['PAUSED', 'Half time', 45]);
  assert.ok(m.stats); // a new score does not wipe the statistics
  m = await as({ period_started_at: new Date(Date.now() - 70 * 60000).toISOString() }); // right after the break: still the first half's start
  assert.equal(m.live.label, 'Second half');
  assert.ok(m.live.minute > 45 && m.live.minute < 90, m.live.minute); // worked out from the kickoff
  m = await as({ period: '1st_half', period_started_at: new Date(Date.now() - 46.5 * 60000).toISOString() });
  assert.deepEqual([m.live.label, m.live.minute], ["45+2'", 45]);
  m = await as({ period: null, period_started_at: null }); // no period said: worked out from the kickoff
  assert.match(m.live.label, /^About \d+'$/);
  m = await as({ period: 'extra_time', home_score: 1, away_score: 1, extra_time_score: { home: 1, away: 0 } });
  assert.deepEqual([m.live.label, m.live.chances, m.score], ['Extra time', null, { home: 2, away: 1 }]);
  m = await as({ status: 'finished', period: 'FT' });
  assert.deepEqual([m.status, m.live.label, m.live.chances], ['IN_PLAY', 'Full time', null]); // the official source closes a match
});

test('the live feed: an old answer is not shown, and a failing feed changes nothing', options, async () => {
  await db.query(`UPDATE fixtures SET stats = jsonb_set(stats, '{live,at}', to_jsonb(${Date.now() - 5 * 60000})) WHERE external_id = 'fd_40'`);
  assert.equal((await inFeed()).status, 'SCHEDULED');
  feed = {};
  const done = await sync();
  assert.deepEqual([done.live, done.matches !== 'failed'], ['failed', true]);
  await syncLiveMatch('fd_40'); // does not throw
});

test('the live feed: after the final whistle the full statistics explain the result at once', options, async () => {
  feed = {
    'events/?finished': { count: 0, results: [] }, 'events/live/': { count: 0, events: [] },
    'events/7001/lineups/': { event_id: 7001, lineup_status: 'confirmed', lineups: {}, unavailable_players: { home: [{ id: 5, name: 'A. Stach', status: 'injured', reason: 'Knock' }], away: [] } },
    'events/7001/stats/': { event_id: 7001, stats: { home: side(64, 19, 8, 9, 2.31), away: side(36, 5, 2, 2, 0.44) } },
    'events/7001/commentary/': { event_id: 7001, commentary: [line('goal', 90, 'away', 'M. Doe', { home: 0, away: 1 }, 3)] },
  };
  matches[6] = match(40, 1, 2, Date.now() - 2.5 * HOUR, 'FINISHED', [0, 1]);
  await sync();
  const m = await inFeed();
  assert.deepEqual([m.status, m.live, m.score], ['FINISHED', null, { home: 0, away: 1 }]);
  assert.deepEqual([m.stats.xg, m.stats.events.length, m.stats.live], [[2.31, 0.44], 1, undefined]);
  assert.deepEqual(m.stats.missing, { home: [{ name: 'A. Stach', why: 'knock' }], away: [], final: true });
  requests = [];
  await sync();
  assert.ok(!requests.some(r => r.includes('7001/stats'))); // once

  // On a busy day: a few at a time, and one match the feed has lost does not hold up the others.
  matches.push(...Array.from({ length: 9 }, (_, i) => match(60 + i, 1, 2, Date.now() - 3 * HOUR, 'FINISHED', [0, 1])));
  await sync();
  await db.query(`UPDATE fixtures SET stats = jsonb_build_object('live', jsonb_build_object('id', external_id)) WHERE external_id LIKE 'fd_6_'`);
  for (let i = 1; i < 9; i++) for (const [what, data] of [['stats', { stats: { home: side(50, 1, 1, 1, 1), away: side(50, 1, 1, 1, 1) } }], ['commentary', { commentary: [] }]]) feed[`events/fd_6${i}/${what}/`] = data;
  [atOnce, most] = [0, 0];
  const done = await sync();
  assert.equal(done['live:final'], 'failed'); // the lost one is asked again
  const { rows: [{ n }] } = await db.query(`SELECT COUNT(*)::int AS n FROM fixtures WHERE external_id LIKE 'fd_6_' AND stats ? 'possession'`);
  assert.equal(n, 8); // statistics without a list of absences are saved too
  assert.ok(most <= 15, `${most} calls at once`);
  delete process.env.BSD_API_KEY;
  requests = [];
  await sync();
  assert.ok(!requests.some(r => r.includes('bzzoiro'))); // no key, no calls
});

test('what an update did, what keeps failing and the calls left are kept for the admin pages', options, async () => {
  const runs = async () => (await db.query(`SELECT success, response_time_ms AS ms, endpoint FROM api_usage_log WHERE source = 'sync' ORDER BY id DESC`)).rows;
  const setting = async (key) => (await db.query('SELECT value FROM engine_settings WHERE key = $1', [key])).rows[0].value;
  process.env.BSD_API_KEY = 'test';
  const before = (await runs()).length;
  feed = {};
  await sync();
  const [run] = await runs(), { matches: scores, failed } = JSON.parse(run.endpoint);
  assert.deepEqual([run.success, typeof scores, failed.includes('live:teams'), failed.includes('matches')], [false, 'number', true, false]);
  assert.ok(run.ms >= 0);
  const { error, since } = await setting('sync:live:teams');
  assert.equal(error, 'Not found');
  assert.ok(Date.now() - since < 60000);
  await sync();
  assert.equal((await setting('sync:live:teams')).since, since); // since the first time, not the last

  feed = { 'events/?finished': { count: 0, results: [] } };
  await sync();
  assert.deepEqual(await setting('sync:live:teams'), {});
  const quota = await setting('live:quota');
  assert.deepEqual([quota.left, quota.of], [7213, 7500]);
  assert.ok(Math.abs(quota.resetAt - Date.now() - 52800000) < 60000);

  delete process.env.BSD_API_KEY;
  await sync();
  assert.deepEqual([(await runs())[0].success, JSON.parse((await runs())[0].endpoint).failed], [true, []]);
  assert.deepEqual(await syncLeagues(), {}); // nothing was due
  await sync({ full: false }); // runs every minute while a match is on
  assert.equal((await runs()).length, before + 4);
});
