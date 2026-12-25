// Backtest of engine/clubModel.js. Every match is predicted from earlier matches only.
//   node scripts/backtest-club.mjs            print the table
//   node scripts/backtest-club.mjs --write    also update config/clubBacktest.json (shown on the site)
import fs from 'node:fs';
import { DIVISIONS, fetchResults, seasonCodes } from '../services/footballDataCsv.js';
import { devig, marketGoals, fitRatings, ratingGoals, predictClub } from '../engine/clubModel.js';

const [warmup, ...tested] = seasonCodes(4);
const pct = (p) => p && [p.home / 100, p.draw / 100, p.away / 100];
const brier = (p, o) => p.reduce((s, x, i) => s + (x - (i === o)) ** 2, 0) / 3; // same scale as the ledger

const rows = [];
for (const div of Object.values(DIVISIONS)) {
  const seasons = await Promise.all([warmup, ...tested].map(s => fetchResults(div, [s])));
  const all = seasons.flat();
  for (const m of all) { m.goals = marketGoals(m.close); m.o = m.score[0] > m.score[1] ? 0 : m.score[0] === m.score[1] ? 1 : 2; }
  const base = [0, 1, 2].map(o => seasons[0].filter(m => m.o === o).length / seasons[0].length);
  seasons.slice(1).forEach((ms, i) => {
    for (const [day, today] of Map.groupBy(ms, m => m.day)) {
      const ratings = fitRatings(all, day);
      for (const m of today) {
        const goals = ratingGoals(ratings, m.home, m.away);
        const call = predictClub(goals, marketGoals(m.pre));
        rows.push({ season: tested[i], o: m.o, odds: m.pre.odds, base, ratings: pct(predictClub(goals).probabilities),
          blend: pct(call.probabilities), theirs: pct(call.marketProbs), market: devig(m.pre.odds), closing: devig(m.close.odds) });
      }
    }
  });
}

const score = (set, key) => {
  const r = set.filter(x => x[key]);
  const mean = (f) => r.reduce((s, x) => s + f(x), 0) / r.length;
  return { brier: +mean(x => brier(x[key], x.o)).toFixed(4), accuracy: +(100 * mean(x => +(x[key].indexOf(Math.max(...x[key])) === x.o))).toFixed(1) };
};
const report = (set) => ({ matches: set.length, ...Object.fromEntries(['base', 'ratings', 'blend', 'market', 'closing'].map(k => [k, score(set, k)])) });

// One unit on every result we rate higher than the bookmakers do, at their average odds.
const profits = rows.filter(r => r.theirs).flatMap(r => r.blend.flatMap((p, i) => p > r.theirs[i] ? [r.o === i ? r.odds[i] - 1 : -1] : []));
const higherThanMarket = { bets: profits.length, returnPct: +(100 * profits.reduce((s, x) => s + x, 0) / profits.length).toFixed(1) };

const out = { seasons: tested, ...report(rows), higherThanMarket, bySeason: Object.fromEntries(tested.map(s => [s, report(rows.filter(r => r.season === s))])) };
console.log(JSON.stringify(out, null, 1));
const calib = Array.from({ length: 10 }, () => [0, 0, 0]);
for (const r of rows) r.blend.forEach((p, i) => { const b = calib[Math.min(9, Math.floor(p * 10))]; b[0]++; b[1] += p; b[2] += +(r.o === i); });
console.log('said → happened:', calib.filter(b => b[0] > 50).map(b => `${(100 * b[1] / b[0]).toFixed(0)}% → ${(100 * b[2] / b[0]).toFixed(0)}%`).join(', '));
if (process.argv.includes('--write')) fs.writeFileSync(new URL('../config/clubBacktest.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
