import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyForm, addMatch, formOf, situation, adjust, fitWeights, COLUMNS } from '../engine/clubFactors.js';
import { parseCsv } from '../services/footballDataCsv.js';

const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);
const TEAM = { chances: 0, leaky: 0, form: 0, idle: 0, mustWin: 0, europe: 0, tired: 0, crowded: 0 };
const FLAT = { home: TEAM, away: TEAM, afterBreak: 0, spring: 0, winter: 0 };

// ─── Chances ────────────────────────────────────────────────────────

const meeting = (day, shots, score = [1, 1]) => ({ day, home: 'A', away: 'B', score, stats: shots ? { shots } : {}, goals: [1.5, 1.2] });

test('a side that creates more than the odds expected is rated up, and the effect fades', () => {
  const form = emptyForm();
  for (let i = 0; i < 10; i++) addMatch(form, meeting(i * 7, [8, 3]));
  const [a, b, later] = [formOf(form, 'A', 64), formOf(form, 'B', 64), formOf(form, 'A', 64 + 180)];
  assert.ok(a.chances > 0.2 && a.leaky < 0, JSON.stringify(a));
  assert.ok(b.chances < 0 && b.leaky > 0.2, JSON.stringify(b));
  assert.ok(later.chances > 0 && later.chances < a.chances);
  assert.deepEqual(formOf(form, 'never seen', 64), { chances: 0, leaky: 0 });
});

test('it learns from the chances, and from the goals only when shots were not recorded', () => {
  const after = (match) => { const form = emptyForm(); addMatch(form, match); return formOf(form, 'A', 1).chances; };
  assert.ok(after(meeting(0, [2, 5], [4, 0])) < 0); // four goals from two shots on target: luck
  assert.ok(after(meeting(0, null, [4, 0])) > 0);
});

test('it reads the shots from a row of the results file', () => {
  const [row] = parseCsv('Div,Date,HomeTeam,AwayTeam,FTHG,FTAG,HST,AST\nE0,20/12/2026,A,B,4,0,2,5');
  const form = emptyForm();
  addMatch(form, { ...row, goals: [1.5, 1.2] });
  assert.ok(formOf(form, 'A', row.day).chances < 0);
});

test('a match reports what it changed', () => {
  const form = emptyForm();
  addMatch(form, meeting(0, [5, 4]));
  const before = [formOf(form, 'A', 7), formOf(form, 'B', 7)];
  const change = addMatch(form, meeting(7, [9, 1]));
  near(change.home.chances, formOf(form, 'A', 7).chances - before[0].chances, 1e-9);
  near(change.away.leaky, formOf(form, 'B', 7).leaky - before[1].leaky, 1e-9);
  assert.ok(change.home.chances > 0 && change.away.chances < 0);
});

// ─── Table and calendar ─────────────────────────────────────────────

// 18 teams, one round a week. The team with the lower number wins; 15 and 16 are equals.
const WEEK = 7, START = Date.UTC(2026, 7, 15) / 86400000;
const strength = (n) => (n === 16 ? 15 : n);
function season(rounds) {
  const out = [];
  for (let r = 0; r < rounds; r++) {
    const ring = [1, ...Array.from({ length: 17 }, (_, i) => 2 + ((i + r) % 17))];
    for (let i = 0; i < 9; i++) {
      const [h, a] = r % 2 ? [ring[17 - i], ring[i]] : [ring[i], ring[17 - i]];
      const diff = strength(a) - strength(h);
      out.push({ day: START + r * WEEK, home: `T${h}`, away: `T${a}`, score: diff > 0 ? [2, 0] : diff < 0 ? [0, 1] : [1, 1] });
    }
  }
  return out;
}

test('late in the season: who has nothing left to play for, and who must win', () => {
  const at = (rounds, home, away) => situation({ day: START + rounds * WEEK, home, away }, season(rounds));
  const late = at(28, 'T10', 'T15');
  assert.deepEqual([late.home.idle, late.home.mustWin], [1, 0]);
  assert.deepEqual([late.away.idle, late.away.mustWin], [0, 1]);
  const early = at(12, 'T10', 'T15');
  assert.deepEqual([early.home.idle, early.away.mustWin], [0, 0]);
  const playOff = at(34, 'T10', 'T15'); // every league match is played: the table has nothing to say
  assert.deepEqual([playOff.home.idle, playOff.away.mustWin], [0, 0]);
});

test('form is the last five league results against an average side', () => {
  const s = situation({ day: START + 10 * WEEK, home: 'T1', away: 'T18' }, season(10));
  near(s.home.form, 1 - 0.45, 1e-9);
  near(s.away.form, 0 - 0.45, 1e-9);
  assert.equal(situation({ day: START + 3 * WEEK, home: 'T1', away: 'T18' }, season(3)).home.form, 0); // too few to say
});

test('the calendar: short rest, a crowded fortnight, a European night, a break', () => {
  const played = (day, home, away) => ({ day, home, away, score: [1, 0] });
  const league = [played(300, 'A', 'B'), played(300, 'C', 'D'), played(304, 'A', 'C'), { day: 308, home: 'A', away: 'D', score: null }];
  const busy = situation({ day: 311, home: 'A', away: 'B' }, league, { A: [306] });
  assert.deepEqual([busy.home.tired, busy.home.crowded, busy.home.europe], [1, 1, 0]); // 300, 304, 306, 308
  assert.deepEqual([busy.away.tired, busy.away.crowded, busy.away.europe], [0, 0, 0]);
  assert.equal(situation({ day: 309, home: 'A', away: 'B' }, league, { A: [306] }).home.europe, 1);
  assert.equal(situation({ day: 320, home: 'B', away: 'C' }, league).afterBreak, 1);
  assert.equal(situation({ day: 320, home: 'A', away: 'C' }, league).afterBreak, 1);
  assert.equal(situation({ day: 319, home: 'A', away: 'C' }, league).afterBreak, 0); // A played 11 days ago
  assert.equal(situation({ day: 390, home: 'B', away: 'C' }, league).afterBreak, 0); // a new season, not a break
});

test('the time of year', () => {
  const on = (date) => { const { spring, winter } = situation({ day: Date.parse(date) / 86400000, home: 'A', away: 'B' }, []); return [spring, winter]; };
  assert.deepEqual([on('2026-12-26'), on('2027-04-10'), on('2026-10-03')], [[0, 1], [1, 0], [0, 0]]);
});

// ─── Weights ────────────────────────────────────────────────────────

const WEIGHTS = { level: [0, 0], ...Object.fromEntries(Object.keys(COLUMNS).map(k => [k, 0])) };

test('factors move the goal rates, and every effect is listed with the team it helps or hurts', () => {
  const weights = { ...WEIGHTS, level: [0.01, -0.01], rivalIdle: 0.12, europe: -0.04, afterBreak: -0.03 };
  const { goals, effects } = adjust([1.5, 1.2], { ...FLAT, away: { ...TEAM, idle: 1, europe: 1 }, afterBreak: 1 }, weights);
  near(goals[0], 1.5 * Math.exp(0.01 + 0.12 - 0.03), 1e-9);
  near(goals[1], 1.2 * Math.exp(-0.01 - 0.04 + 0.03), 1e-9);
  assert.deepEqual(effects.map(e => [e.key, e.side, +e.effect.toFixed(3)]),
    [['rivalIdle', 'home', 0.12], ['afterBreak', 'home', -0.03], ['europe', 'away', -0.04], ['afterBreak', 'away', 0.03]]);
  assert.deepEqual(adjust([1.5, 1.2], FLAT, WEIGHTS), { goals: [1.5, 1.2], effects: [] });
  assert.deepEqual(adjust([1, 1], { ...FLAT, afterBreak: 1 }, weights).effects.map(e => e.effect), [-0.03, 0.03]);
});

test('fitting finds the weights that made the goals, and shrinks what the data cannot support', () => {
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const poisson = (mean) => { let k = 0, p = random(); const stop = Math.exp(-mean); while (p > stop) { k++; p *= random(); } return k; };
  const matches = Array.from({ length: 20000 }, () => {
    const side = () => ({ ...TEAM, chances: random() - 0.5, idle: +(random() < 0.2) });
    const factors = { ...FLAT, home: side(), away: side() };
    const { goals } = adjust([1.5, 1.2], factors, { ...WEIGHTS, chances: 0.3, rivalIdle: 0.15 });
    return { rates: [1.5, 1.2], factors, score: goals.map(poisson) };
  });
  const { weights, z } = fitWeights(matches, 1);
  near(weights.chances, 0.3, 0.05);
  near(weights.rivalIdle, 0.15, 0.04);
  assert.ok(z.chances > 6 && Math.abs(weights.level[0]) < 0.03);
  assert.equal(weights.europe, 0); // never happened
  assert.ok(Math.abs(fitWeights(matches, 1e5).weights.chances) < 0.03);
});
