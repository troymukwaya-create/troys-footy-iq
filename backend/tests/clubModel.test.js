import { test } from 'node:test';
import assert from 'node:assert/strict';
import { devig, impliedGoals, marketGoals, fitRatings, ratingGoals, predictClub } from '../engine/clubModel.js';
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
  const p = predictClub([1.9, 0.8]);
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

test('predictClub adds up, and blends towards the market when odds exist', () => {
  const alone = predictClub([1.5, 1.2]);
  const blended = predictClub([1.5, 1.2], marketGoals({ odds: [1.4, 5, 8], ou: [1.8, 2.0] }));
  const sum = (p) => p.home + p.draw + p.away;
  near(sum(alone.probabilities), 100, 0.2);
  near(sum(blended.probabilities), 100, 0.2);
  assert.equal(alone.marketProbs, null);
  assert.ok(blended.probabilities.home > alone.probabilities.home);
  assert.ok(blended.probabilities.home < blended.marketProbs.home);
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
