// Learns the weights in engine/clubFactors.js and measures engine/clubModel.js.
//   node scripts/backtest-club.mjs            print the numbers
//   node scripts/backtest-club.mjs --write    also update config/clubFactors.json (the weights)
//                                             and config/clubBacktest.json (shown on the site)
// Every match is predicted from earlier matches only, with weights learned from
// earlier seasons only. Run it once a season; it takes about a minute.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import axios from 'axios';
import { DIVISIONS, parseCsv, seasonCodes } from '../services/footballDataCsv.js';
import { devig, marketGoals, fitRatings, ratingGoals, predictClub, describeCall, liveChances } from '../engine/clubModel.js';
import { COLUMNS, PLACES, emptyForm, addMatch, situation, withForm, fitWeights } from '../engine/clubFactors.js';

const [warmup, ...seasons] = seasonCodes(15);
const tested = seasons.slice(-4);
const WINDOW = 760;                      // days of matches behind the ratings: two seasons, like the site
const RIDGE = { alone: 200, withOdds: 1500 };
const EMPTY_STADIUMS = [18330, 18810];   // March 2020 to June 2021: left out of the learning
// Days of Champions, Europa and Conference League matches per club, from openfootball (public domain).
// The two smaller cups are only covered from 2020, and nothing after May 2026.
const NIGHTS = JSON.parse(fs.readFileSync(new URL('./european-nights.json', import.meta.url), 'utf8'));

// ─── Matches ────────────────────────────────────────────────────────
// Finished seasons are kept in a temporary folder, so a second run needs only this season's files.
const folder = path.join(os.tmpdir(), 'oddyessa-results');
fs.mkdirSync(folder, { recursive: true });
async function load(div, season) {
  const file = path.join(folder, `${season}_${div}.csv`);
  if (season === seasons.at(-1) || !fs.existsSync(file)) {
    const { data } = await axios.get(`https://www.football-data.co.uk/mmz4281/${season}/${div}.csv`, { timeout: 30000, responseType: 'arraybuffer' });
    fs.writeFileSync(file, data);
  }
  return parseCsv(fs.readFileSync(file, 'latin1').replace(/^ï»¿/, '')).filter(m => m.score).map(m => ({ ...m, season }));
}

const resultOf = ([h, a]) => (h > a ? 0 : h === a ? 1 : 2);
const rows = [];
for (const [code, div] of Object.entries(DIVISIONS)) {
  const files = [];
  for (const season of [warmup, ...seasons]) files.push(await load(div, season));
  const matches = files.flat().sort((a, b) => a.day - b.day);
  for (const m of matches) m.goals = marketGoals(m.close);
  const form = emptyForm(), last = {}, meetings = {};
  for (const [day, today] of Map.groupBy(matches, m => m.day)) {
    const ratings = fitRatings(matches.filter(m => m.day < day && m.day > day - WINDOW), day);
    const thisSeason = matches.filter(m => m.season === today[0].season);
    for (const m of today) {
      const s = situation(m, thisSeason, NIGHTS[div[0]], PLACES[code]);
      const pair = [m.home, m.away].sort().join();
      rows.push({
        season: m.season, day, score: m.score, half: m.stats.half, o: resultOf(m.score), odds: m.pre.odds,
        rates: ratingGoals(ratings, m.home, m.away), market: marketGoals(m.pre), last: m.goals, closing: devig(m.close.odds),
        factors: withForm(s, form, m),
        // Things people swear by. None of them is in the engine: see "popular beliefs" below.
        beliefs: { last: [last[m.home], last[m.away]], season: m.season, bogey: (meetings[pair]?.[m.home] || 0) / ((meetings[pair]?.n || 0) + 4), mondayOrFriday: +[1, 5].includes(new Date(day * 864e5).getUTCDay()) },
      });
    }
    for (const m of today) {
      if (!m.goals) continue;
      addMatch(form, m);
      const surprise = (m.score[0] - m.goals[0]) - (m.score[1] - m.goals[1]);
      const met = meetings[[m.home, m.away].sort().join()] ||= { n: 0, [m.home]: 0, [m.away]: 0 };
      met.n++; met[m.home] += surprise; met[m.away] -= surprise;
      last[m.home] = { season: m.season, reds: m.stats.reds?.[0], margin: m.score[0] - m.score[1] };
      last[m.away] = { season: m.season, reds: m.stats.reds?.[1], margin: m.score[1] - m.score[0] };
    }
  }
}

// ─── Learning ───────────────────────────────────────────────────────
const learnable = rows.filter(r => r.season !== warmup && r.market && !(r.day > EMPTY_STADIUMS[0] && r.day < EMPTY_STADIUMS[1]));
const withRating = (r) => ({
  ...r.factors,
  home: { ...r.factors.home, rating: Math.log(r.rates[0] / r.market[0]) },
  away: { ...r.factors.away, rating: Math.log(r.rates[1] / r.market[1]) },
});
const learn = (set) => ({
  alone: fitWeights(set, RIDGE.alone),
  withOdds: fitWeights(set.map(r => ({ rates: r.market, factors: withRating(r), score: r.score })), RIDGE.withOdds),
});
const pct = (p) => p && [p.home / 100, p.draw / 100, p.away / 100];
const judged = [];
for (const season of tested) {
  const learned = learn(learnable.filter(r => r.season < season));
  const weights = { alone: learned.alone.weights, withOdds: learned.withOdds.weights };
  const before = rows.filter(r => r.season < season);
  const base = [0, 1, 2].map(o => before.filter(r => r.o === o).length / before.length);
  for (const r of rows.filter(x => x.season === season)) {
    const call = predictClub(r.rates, r.factors, r.market, weights), view = describeCall(call);
    const [h, a] = view.topScorelines[0].score.split('-').map(Number);
    judged.push({
      ...r, base, goals: call.goals, ratings: pct(describeCall({ goals: r.rates }).probabilities), own: pct(view.modelProbs), blend: pct(view.probabilities),
      late: pct(describeCall(predictClub(r.rates, r.factors, r.last, weights)).probabilities), // the same with the last odds before kickoff
      market: devig(r.odds), shown: { score: `${h}-${a}`, exact: h === r.score[0] && a === r.score[1], result: resultOf([h, a]) === r.o, close: view.tooClose },
    });
  }
}

// ─── The numbers ────────────────────────────────────────────────────
const mean = (list, f) => list.reduce((s, x) => s + f(x), 0) / list.length;
const round = (x, digits) => +x.toFixed(digits);
const brier = (p, o) => p.reduce((s, x, i) => s + (x - (i === o)) ** 2, 0) / 3; // same scale as the ledger
const score = (set, key) => {
  const r = set.filter(x => x[key]);
  return { brier: round(mean(r, x => brier(x[key], x.o)), 4), accuracy: round(100 * mean(r, x => +(x[key].indexOf(Math.max(...x[key])) === x.o)), 1), logLoss: round(mean(r, x => -Math.log(x[key][x.o])), 5) };
};
const report = (set) => ({ matches: set.length, ...Object.fromEntries(['base', 'ratings', 'own', 'blend', 'market', 'late', 'closing'].map(k => [k, score(set, k)])) });

// One unit on every result our own engine rates higher than the bookmakers do, at their average odds.
const profits = judged.filter(r => r.market).flatMap(r => r.own.flatMap((p, i) => (p > r.market[i] ? [r.o === i ? r.odds[i] - 1 : -1] : [])));
const spread = Object.entries(Object.groupBy(judged, r => r.shown.score)).map(([s, list]) => [s, round(100 * list.length / judged.length, 1)]).sort((a, b) => b[1] - a[1]);
const backtest = {
  seasons: tested, ...report(judged),
  higherThanMarket: { bets: profits.length, returnPct: round(100 * mean(profits, x => x), 1) },
  scores: {
    exact: round(100 * mean(judged, r => +r.shown.exact), 1), result: round(100 * mean(judged, r => +r.shown.result), 1),
    tooClose: round(100 * mean(judged, r => +r.shown.close), 1), shown: Object.fromEntries(spread.slice(0, 8)),
  },
  bySeason: Object.fromEntries(tested.map(s => [s, report(judged.filter(r => r.season === s))])),
};
console.log(JSON.stringify(backtest, null, 1));
const table = Array.from({ length: 10 }, () => [0, 0, 0]);
for (const r of judged) r.blend.forEach((p, i) => { const b = table[Math.min(9, Math.floor(p * 10))]; b[0]++; b[1] += p; b[2] += +(r.o === i); });
console.log('said → happened:', table.filter(b => b[0] > 50).map(b => `${(100 * b[1] / b[0]).toFixed(0)}% → ${(100 * b[2] / b[0]).toFixed(0)}%`).join(', '));

// ─── In play: the constants in liveChances() ────────────────────────
const halves = rows.filter(r => r.season < tested[0] && r.half && r.market);
const early = halves.reduce((s, r) => s + r.half[0] + r.half[1], 0) / halves.reduce((s, r) => s + r.score[0] + r.score[1], 0);
const lead = {};
for (const r of halves) for (const i of [0, 1]) {
  const t = lead[Math.max(-3, Math.min(3, r.half[i] - r.half[1 - i]))] ||= [0, 0];
  t[0] += r.score[i] - r.half[i]; t[1] += r.market[i] * (1 - early);
}
console.log(`goals before half time: ${early.toFixed(3)}; goals after it by lead:`, Object.entries(lead).sort((a, b) => a[0] - b[0]).map(([d, [g, e]]) => `${d}: ${(g / e).toFixed(3)}`).join(', '));
const atHalf = judged.filter(r => r.half).map(r => ({ o: r.o, live: pct(liveChances({ goals: r.goals, score: r.half, minute: 45 })), before: r.blend }));
console.log('at half time', JSON.stringify(score(atHalf, 'live')), 'before kickoff', JSON.stringify(score(atHalf, 'before')));

// ─── What each factor is worth, over all seasons ────────────────────
const { alone, withOdds } = learn(learnable);
/** One factor's weight in percent more or fewer goals. For a scale: at a clearly good value, one standard deviation up. */
function worth(key, { weights, z }, v) {
  const flag = v.every(x => Math.abs(x) === 1 || !x);
  const size = flag ? 1 : Math.sqrt(mean(v, x => x * x));
  return { key, percent: round(100 * (Math.exp(weights[key] * size) - 1), 1), z: round(z[key], 1), sides: flag ? v.filter(Boolean).length : v.length };
}
const values = (key, factorsOf) => learnable.map(factorsOf).flatMap(f => [COLUMNS[key](f.home, f.away, f, 1), COLUMNS[key](f.away, f.home, f, -1)]);
const effects = Object.keys(COLUMNS).filter(k => alone.weights[k]).map(key => worth(key, alone, values(key, r => r.factors)));
const corrections = Object.keys(COLUMNS).map(key => worth(key, withOdds, values(key, withRating))); // against what the odds say
// Popular beliefs, each tested alone on top of the ratings.
const lastOf = (r, i) => (r.beliefs.last[i]?.season === r.season ? r.beliefs.last[i] : null);
const BELIEFS = {
  afterRedCard: (r, i) => +(lastOf(r, i)?.reds > 0),
  afterHeavyDefeat: (r, i) => +(lastOf(r, i)?.margin <= -3),
  afterBigWin: (r, i) => +(lastOf(r, i)?.margin >= 3),
  bogeyTeam: (r, i) => (i ? -1 : 1) * r.beliefs.bogey,
  mondayOrFriday: (r) => r.beliefs.mondayOrFriday,
};
const beliefs = Object.entries(BELIEFS).map(([key, value]) => {
  const set = learnable.map(r => ({ rates: r.rates, score: r.score, factors: { home: { x: value(r, 0) }, away: { x: value(r, 1) } } }));
  return worth(key, fitWeights(set, 1, { [key]: (own) => own.x }), set.flatMap(r => [r.factors.home.x, r.factors.away.x]));
});
console.table(effects); console.table(corrections); console.table(beliefs);

if (process.argv.includes('--write')) {
  const short = ({ weights }) => Object.fromEntries(Object.entries(weights).map(([k, v]) => [k, Array.isArray(v) ? v.map(x => round(x, 4)) : round(v, 4)]));
  const write = (name, data) => fs.writeFileSync(new URL(`../config/${name}.json`, import.meta.url), JSON.stringify(data, null, 1) + '\n');
  write('clubFactors', { seasons: [seasons[0], seasons.at(-1)], matches: learnable.length, alone: short(alone), withOdds: short(withOdds), effects, corrections, beliefs });
  write('clubBacktest', backtest);
}
