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

let db, syncLeagues, getMatches, getTable, matches, odds, requests, stuck;

const team = (id) => ({ id: 90000 + id, name: `Team ${id} FC`, shortName: `Team ${id}`, tla: `T${id}`, crest: null });
const match = (id, home, away, kickoff, status = 'TIMED', score = null) => ({
  id, utcDate: new Date(kickoff).toISOString(), status, matchday: 1, stage: 'REGULAR_SEASON',
  competition: { code: 'PL', name: 'Premier League' }, area: { name: 'England' },
  homeTeam: team(home), awayTeam: team(away),
  score: { duration: 'REGULAR', winner: null, fullTime: { home: score?.[0] ?? null, away: score?.[1] ?? null }, halfTime: {} },
});

// Everything the job downloads.
const adapter = async (config) => {
  const path = (config.baseURL || '') + config.url;
  requests.push(path + JSON.stringify(config.params || {}));
  if (stuck && path.endsWith('/standings')) { stuck(); return new Promise(() => {}); }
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
const results = ['Div,Date,HomeTeam,AwayTeam,FTHG,FTAG,AvgH,AvgD,AvgA,Avg>2.5,Avg<2.5',
  ...past.flatMap(({ n, a, b }) => [`E0,${csvDate(day(n))},Alpha,Beta,${a},1.5,4.2,6.5,1.8,2.0`, `E0,${csvDate(day(n))},Gamma,Delta,${b},3.1,3.3,2.3,2.0,1.8`]),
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
  ({ syncLeagues } = await import('../jobs/leagueSync.js'));
  ({ getMatches, getTable } = await import('../services/matchStore.js'));
  await db.initDb();
  await db.query('TRUNCATE fixtures, teams, predictions, model_performance, model_runs, league_standings, market_predictions RESTART IDENTITY CASCADE');
  await db.query(`DELETE FROM engine_settings WHERE key LIKE 'sync:%' OR key LIKE 'club:%'`);
  requests = [];
  odds = `Div,Date,HomeTeam,AwayTeam,AvgH,AvgD,AvgA,Avg>2.5,Avg<2.5\nE0,${csvDate(new Date())},Alpha,Beta,1.4,4.8,8,1.7,2.1`;
  matches = [
    ...past.flatMap(({ n, a, b }, i) => [match(10 + i, 1, 2, day(n), 'FINISHED', a), match(20 + i, 3, 4, day(n), 'FINISHED', b)]),
    match(1, 1, 2, Date.now() + HOUR), match(2, 3, 4, Date.now() + HOUR),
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
    SELECT id, external_id, 'club-ratings-market-v1', 0, 100, 0, '{"modelGoals":[1,1],"marketGoals":null}' FROM fixtures WHERE external_id = 'fd_3'`);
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
    assert.ok(next.probability.reasoning.reasons.length && next.ai.verdict);
    assert.equal((await get('analysis/fd_5')).status, undefined);

    const [result, goals] = (await get('odds/fd_4/markets')).data;
    assert.deepEqual(result.outcomes.map(o => o.odds), [8, 4.8, 1.4]);
    assert.ok(Math.abs(result.outcomes.reduce((sum, o) => sum + o.market_probability, 0) - 1) < 0.001);
    assert.equal(goals.outcomes[0].model_probability, next.probability.overUnder.over25 / 100);

    // The verdict uses the numbers from before kickoff and agrees with the grade.
    const done = await get('analysis/fd_1');
    assert.deepEqual([done.verdict.actualOutcome, done.verdict.outcomeCorrect, done.verdict.inLedger], ['HOME', true, true]);
    assert.equal(done.verdict.brier, (await graded())[0].brier);

    // The public file holds every recorded prediction: played matches with their score, the others without.
    const [names, ...lines] = (await (await fetch(`http://localhost:${server.address().port}/results/ledger.csv`)).text()).trim().split('\n').map(line => line.split(','));
    assert.equal(lines.length, Number((await db.query(`SELECT count(*) FROM predictions WHERE model_version = 'club-ratings-market-v1'`)).rows[0].count));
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
