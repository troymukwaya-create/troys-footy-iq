import { test } from 'node:test';
import assert from 'node:assert/strict';
import { devig, impliedGoals, marketGoals, fitRatings, ratingGoals, predictClub, describeCall, liveChances, minuteOf } from '../engine/clubModel.js';
import { parseCsv, pairTeams, seasonCodes } from '../services/footballDataCsv.js';

const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);

test('devig removes the margin and rejects unusable odds', () => {
  const p = devig([2.0, 3.5, 4.0]);
  near(p.reduce((a, b) => a + b), 1, 1e-6);
  assert.ok(p[0] > p[1] && p[1] > p[2]);
  assert.equal(devig([2.0, null, 4.0]), null);
  assert.equal(devig(null), null);
});

test('implied goal rates reproduce the odds they came from', () => {
  const p = describeCall({ goals: [1.9, 0.8] });
  const goals = impliedGoals([p.probabilities.home, p.probabilities.draw, p.probabilities.away].map(x => x / 100));
  near(goals[0], 1.9, 0.03);
  near(goals[1], 0.8, 0.03);
});

test('ratings recover who is strong, and ignore matches from today on', () => {
  const strength = { A: 1.5, B: 1.0, C: 0.7 };
  const matches = [];
  let day = 0;
  for (let round = 0; round < 10; round++) {
    for (const home of 'ABC') for (const away of 'ABC') {
      if (home !== away) matches.push({ day: day++, home, away, goals: [1.5 * strength[home] / strength[away], 1.2 * strength[away] / strength[home]] });
    }
  }
  const ratings = fitRatings(matches, day);
  const [h, a] = ratingGoals(ratings, 'A', 'C');
  near(h, 1.5 * 1.5 / 0.7, 0.25);
  near(a, 1.2 * 0.7 / 1.5, 0.1);

  const future = { day, home: 'C', away: 'A', goals: [9, 0.1] };
  assert.deepEqual(fitRatings([...matches, future], day), ratings);
});

test('a side with no history is treated as weaker than average, not as an error', () => {
  const [h, a] = ratingGoals({ base: [1.5, 1.2], teams: { A: [1, 1] } }, 'A', 'Newcomer');
  assert.ok(h > 1.5 && a < 1.2);
});

// ─── The prediction ─────────────────────────────────────────────────

const SIDE = { chances: 0, leaky: 0, form: 0, idle: 0, mustWin: 0, europe: 0, tired: 0, crowded: 0 };
const PLAIN = { home: SIDE, away: SIDE, afterBreak: 0, spring: 0, winter: 0 };
const MARKET = marketGoals({ odds: [1.4, 5, 8], ou: [1.8, 2.0] });
const sum = (p) => p.home + p.draw + p.away;

test('without odds: our ratings, moved by what we know about the match', () => {
  const plain = predictClub([1.5, 1.2], PLAIN);
  const idle = predictClub([1.5, 1.2], { ...PLAIN, away: { ...SIDE, idle: 1 } });
  near(plain.goals[0], 1.5, 0.05);
  assert.ok(idle.goals[0] > 1.05 * plain.goals[0]);
  near(idle.goals[1], plain.goals[1], 1e-9);
  assert.deepEqual(idle.effects.map(e => [e.key, e.side]), [['rivalIdle', 'home']]);
  assert.deepEqual([plain.market, plain.goals], [null, plain.own]);
});

test('with odds: they lead, and our own view only nudges them', () => {
  const call = predictClub([1.5, 1.2], PLAIN, MARKET);
  for (const i of [0, 1]) {
    near(call.goals[i] / MARKET[i], 1, 0.08);
    assert.ok(Math.abs(call.goals[i] - call.own[i]) > Math.abs(call.goals[i] - MARKET[i]));
  }
  assert.deepEqual(call.own, predictClub([1.5, 1.2], PLAIN).goals);
});

test('a stored prediction shows the same numbers however the engine changes later', () => {
  const stored = JSON.parse(JSON.stringify(predictClub([1.5, 1.2], PLAIN, MARKET)));
  const view = describeCall(stored);
  near(sum(view.probabilities), 100, 0.2);
  near(view.expectedGoals.home, stored.goals[0], 0.005);
  assert.ok(view.modelProbs.home < view.marketProbs.home);
  assert.equal(describeCall({ goals: [1.5, 1.2], own: [1.5, 1.2], market: null }).marketProbs, null);
});

test('the score we show fits the result we predict, unless it is too close to call', () => {
  const win = describeCall({ goals: [1.6, 1.0] });
  assert.equal(win.tooClose, false);
  assert.deepEqual(win.topScorelines.slice(0, 2).map(s => s.score), ['1-0', '1-1']); // 1-1 is a little likelier, but we say home win
  assert.equal(describeCall({ goals: [0.8, 2.3] }).topScorelines[0].score, '0-2');
  assert.equal(describeCall({ goals: [2.0, 1.45] }).topScorelines[0].score, '2-1');
  const even = describeCall({ goals: [1.3, 1.25] });
  assert.deepEqual([even.tooClose, even.topScorelines[0].score], [true, '1-1']);
  for (const { topScorelines: list } of [win, even]) {
    assert.equal(new Set(list.map(s => s.score)).size, 8);
    assert.deepEqual(list.slice(1), list.slice(1).sort((a, b) => b.probability - a.probability));
  }
});

// ─── In play ────────────────────────────────────────────────────────

test('live chances start at the prediction and end at the result', () => {
  const goals = [1.7, 1.0], before = describeCall({ goals }).probabilities;
  const at = (score, minute, reds) => liveChances({ goals, score, minute, reds });
  for (const k of ['home', 'draw', 'away']) near(at([0, 0], 0)[k], before[k], 2.5);
  near(sum(at([2, 1], 63)), 100, 0.2);
  assert.ok(at([1, 0], 80).home > 85);
  assert.ok(at([1, 0], 80).home < at([1, 0], 88).home);
  assert.ok(at([0, 0], 90).draw > 85);
  assert.ok(at([0, 3], 85).away > 99);
});

test('a red card costs the side that gets it', () => {
  const at = (reds) => liveChances({ goals: [1.7, 1.0], score: [0, 0], minute: 30, reds });
  assert.ok(at([1, 0]).home < at([0, 0]).home - 10);
  assert.ok(at([0, 1]).home > at([0, 0]).home + 5);
});

test('the minute comes from the source, or is worked out from kickoff', () => {
  const kickoff = Date.UTC(2026, 11, 26, 15);
  const at = (after, more) => minuteOf({ date: new Date(kickoff), status: 'IN_PLAY', ...more }, kickoff + after * 60000);
  assert.equal(at(70, { minute: 51 }), 51);
  assert.deepEqual([at(-2), at(0.5), at(20), at(46), at(66), at(140)], [1, 1, 21, 45, 50, 90]);
  assert.equal(at(50, { status: 'PAUSED' }), 45);
});

// ─── Files ──────────────────────────────────────────────────────────

test('CSV: what happened in the match, and the column names of older seasons', () => {
  const [now, old] = [
    'Div,Date,HomeTeam,AwayTeam,FTHG,FTAG,HTHG,HTAG,HS,AS,HST,AST,HC,AC,HR,AR,HxG,AxG,AvgH,AvgD,AvgA\nE0,20/12/2026,X,Y,0,1,0,0,18,6,7,2,9,3,1,0,2.11,0.42,2,3.4,4',
    'Div,Date,HomeTeam,AwayTeam,FTHG,FTAG,BbAvH,BbAvD,BbAvA,BbAv>2.5,BbAv<2.5,PSCH,PSCD,PSCA\nE0,20/12/14,X,Y,2,1,2,3.4,4,1.9,1.9,1.9,3.5,4.2',
  ].map(text => parseCsv(text)[0]);
  assert.deepEqual(now.stats, { half: [0, 0], attempts: [18, 6], shots: [7, 2], corners: [9, 3], reds: [1, 0], xg: [2.11, 0.42] });
  assert.deepEqual([old.pre, old.close], [{ odds: [2, 3.4, 4], ou: [1.9, 1.9] }, { odds: [1.9, 3.5, 4.2], ou: [1.9, 1.9] }]);
  assert.deepEqual(old.stats, {});
});

test('CSV parsing: BOM, both date styles, missing closing odds, unplayed rows', () => {
  const [a, b, c] = parseCsv('\uFEFFDiv,Date,HomeTeam,AwayTeam,FTHG,FTAG,AvgH,AvgD,AvgA,Avg>2.5,Avg<2.5,AvgCH,AvgCD,AvgCA\r\n'
    + 'E0,26/12/2026,X,Y,2,1,2,3.4,4,1.9,1.9,1.9,3.5,4.2\r\nE0,26/12/26,Y,Z,0,0,2,3.4,4,,,,,\r\nE0,27/12/2026,Z,X,,,2,3.4,4,1.9,1.9,,,\r\n');
  assert.deepEqual(a.score, [2, 1]);
  assert.deepEqual(a.close.odds, [1.9, 3.5, 4.2]);
  assert.equal(a.day, b.day);
  assert.deepEqual(b.close.odds, [2, 3.4, 4]);
  assert.equal(b.pre.ou, null);
  assert.equal(c.score, null);
  assert.throws(() => parseCsv('<html>gone</html>'));
});

test('teams are paired by results, not spelling, and known pairs are kept', () => {
  const csv = [], ours = [];
  [['Sp Lisbon', 'Porto', [3, 1]], ['Benfica', 'Sp Lisbon', [2, 2]], ['Porto', 'Benfica', [1, 0]]].forEach(([home, away, score], i) => {
    for (let r = 0; r < 3; r++) {
      const s = [score[0] + r, score[1]];
      csv.push({ day: i * 10 + r, home, away, score: s });
      ours.push({ day: i * 10 + r, home: `id:${home}`, away: `id:${away}`, score: s });
    }
  });
  assert.deepEqual(pairTeams(csv, ours), { 'id:Sp Lisbon': 'Sp Lisbon', 'id:Porto': 'Porto', 'id:Benfica': 'Benfica' });
  assert.equal(pairTeams([], [], { x: 'Kept' }).x, 'Kept');
});

test('season codes roll over in July', () => {
  assert.deepEqual(seasonCodes(2, new Date('2026-12-24')), ['2526', '2627']);
  assert.deepEqual(seasonCodes(1, new Date('2027-07-01')), ['2728']);
});
