import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explain } from '../engine/reasoning.js';
import { reviewMatch } from '../engine/clubReview.js';
import { predictClub, describeCall } from '../engine/clubModel.js';

const SIDE = { chances: 0, leaky: 0, form: 0, idle: 0, mustWin: 0, europe: 0, tired: 0, crowded: 0 };
const PLAIN = { home: SIDE, away: SIDE, afterBreak: 0, spring: 0, winter: 0 };
const stored = (ratings, factors, market) => { const call = predictClub(ratings, factors, market); return { ...call, ...describeCall(call) }; };
const why = (...args) => explain({ home: 'Arsenal', away: 'Chelsea', call: stored(...args) });

// ─── How we got to the number ───────────────────────────────────────

test('the steps add up, from the ratings to our own number', () => {
  const w = why([1.8, 1.0], { ...PLAIN, home: { ...SIDE, chances: 0.2, form: 0.3 }, away: { ...SIDE, idle: 1, leaky: -0.1 }, winter: 1 }, [2.8, 0.7]);
  const sum = w.moves.reduce((s, m) => s + m.points, w.start);
  assert.ok(Math.abs(sum - w.own) < 0.01, `${sum} should be ${w.own}`);
  assert.deepEqual([w.pick, w.final > w.own, w.market > w.own], ['home', true, true]);
  assert.match(w.moves[0].text, /Chelsea have nothing left to play for/); // the biggest first
  assert.ok(w.moves[0].points > 1);
});

test('each thing is said once, about the team it is about', () => {
  // A side in form scores more and concedes less: two effects, one line.
  const { moves } = why([1.8, 1.0], { ...PLAIN, away: { ...SIDE, form: -0.45 }, home: { ...SIDE, chances: 0.2 } });
  assert.equal(moves.filter(m => /Chelsea took 0 of the last 15 points/.test(m.text)).length, 1);
  assert.ok(moves.some(m => /Arsenal create 20% more chances than the odds expect/.test(m.text)));
});

test('for an away favourite the points are about the away side', () => {
  const w = why([0.9, 1.8], { ...PLAIN, home: { ...SIDE, idle: 1 } });
  assert.deepEqual([w.pick, w.market, w.own], ['away', null, w.final]);
  assert.ok(w.moves[0].points > 0);
});

test('with odds, the last steps go from the bookmakers to the number we go with', () => {
  const w = why([1.8, 1.0], { ...PLAIN, home: { ...SIDE, form: -0.4 }, away: { ...SIDE, form: 0.4 } }, [1.7, 1.1]);
  const sum = w.corrections.reduce((s, m) => s + m.points, w.market);
  assert.ok(Math.abs(sum - w.final) < 0.01, `${sum} should be ${w.final}`);
  // Bookmakers overrate a run: a bad one moves our number back up.
  const run = w.corrections.find(m => m.text === "The odds make too much of Arsenal's recent results");
  assert.ok(run.points > 0.25, JSON.stringify(w.corrections));
  assert.ok(w.moves.find(m => /Arsenal took 1 of the last 15 points/.test(m.text)).points < 0); // in our own number a bad run counts against them
  assert.deepEqual(why([1.8, 1.0], PLAIN).corrections, []); // no odds, nothing to correct
});

test('a correction says so when our ratings see the match differently', () => {
  const text = (ratings) => why(ratings, PLAIN, [1.2, 1.2]).corrections[0].text;
  assert.equal(text([3, 0.6]), 'Our ratings think more of Arsenal than the odds do');
  assert.equal(text([0.6, 3]), 'Our ratings think more of Chelsea than the odds do');
});

test('things too small to matter are not listed', () => {
  assert.deepEqual(why([1.8, 1.0], { ...PLAIN, home: { ...SIDE, chances: 0.004 } }).moves, []);
});

// ─── What happened ──────────────────────────────────────────────────

const review = (more) => reviewMatch({
  home: 'Arsenal', away: 'Chelsea', goals: [1.9, 0.9], probabilities: { home: 60, draw: 22, away: 18 },
  score: [0, 1], half: [0, 0], stats: null, ...more,
});
const says = (r) => r.reasons.join(' ');

test('a miss with the better chances was bad luck, a miss with the worse ones was ours', () => {
  const unlucky = review({ stats: { xg: [2.1, 0.4], shots: [7, 2], reds: [0, 0] } });
  assert.equal(unlucky.kind, 'unlucky');
  assert.match(says(unlucky), /Arsenal's chances were worth 2\.1 goals, Chelsea's 0\.4/);
  assert.match(says(unlucky), /about 7\d%|about 8\d%/); // how often a side wins with those chances

  const wrong = review({ stats: { xg: [0.6, 1.9] } });
  assert.equal(wrong.kind, 'misjudged');
  assert.match(wrong.title, /Chelsea/);
  assert.equal(review({ stats: { xg: [1.1, 1.0] } }).kind, 'even');
});

test('being right is not always deserved', () => {
  assert.equal(review({ score: [1, 0], stats: { xg: [2.1, 0.4] } }).kind, 'deserved');
  assert.equal(review({ score: [1, 0], stats: { xg: [0.5, 1.8] } }).kind, 'lucky');
});

test('shots on target stand in where a league has no expected goals', () => {
  const r = review({ stats: { shots: [8, 2] } });
  assert.equal(r.kind, 'unlucky');
  assert.match(says(r), /Shots on target: Arsenal 8, Chelsea 2/);
  assert.match(says(review({ stats: { shots: [9, 0] } })), /With chances like that Arsenal win about 9\d% of the time/);
});

test('it names what turned the match', () => {
  assert.match(says(review({ score: [1, 2], half: [1, 0], stats: { xg: [1.5, 1.4] } })), /Arsenal led 1-0 at half time, when their chance was \d\d%/);
  assert.match(says(review({ stats: { xg: [1.0, 1.2], reds: [1, 0] } })), /Arsenal finished with ten men/);
  assert.match(says(review({ score: [0, 3], stats: { xg: [1.2, 0.9] } })), /Chelsea scored 3 from chances worth 0\.9/);
  assert.match(says(review({ score: [2, 1], half: [0, 1], stats: { xg: [2.0, 0.8] } })), /came from 0-1 down at half time/);
});

test('before the stats are in it says so, and says what it knows', () => {
  const r = review({ half: [1, 0], score: [1, 1] });
  assert.equal(r.kind, 'waiting');
  assert.match(says(r), /led 1-0 at half time/);
  assert.deepEqual(r.learned, []);
});

test('it says what the engine changed, per team', () => {
  const r = review({ stats: { xg: [2.1, 0.4], learned: { home: { chances: 0.031, leaky: -0.012 }, away: { chances: -0.02, leaky: 0.001 } } } });
  assert.deepEqual(r.learned, [
    { side: 'home', text: 'We now expect Arsenal to create 3% more chances and allow 1% fewer.' },
    { side: 'away', text: 'We now expect Chelsea to create 2% fewer chances.' },
  ]);
});

test('with the events of the match it names the moment', () => {
  const event = (type, side, minute, score) => ({ type, side, minute: `${minute}'`, player: 'X', score });
  const r = review({ score: [1, 2], half: [1, 0], stats: { xg: [1.6, 1.1], reds: [1, 0], events: [
    event('goal', 'home', 12, [1, 0]), event('red_card', 'home', 34), event('penalty_missed', 'home', 60),
    event('goal', 'away', 71, [1, 1]), event('goal', 'away', '90+3', [1, 2])] } });
  assert.match(says(r), /Arsenal played with ten men from the 34' mark/);
  assert.match(says(r), /Arsenal missed a penalty \(60'\)/);
  assert.match(says(r), /Chelsea's winner came late \(90\+3'\)/);
  // A third goal in the last minute decides nothing.
  assert.doesNotMatch(says(review({ score: [0, 3], stats: { xg: [1, 1], events: [event('goal', 'away', 90, [0, 3])] } })), /came late/);
});
