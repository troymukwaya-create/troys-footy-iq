// ─── CLUB MODEL ─────────────────────────────────────────────────────
// Predictions for the domestic leagues, built on free data only.
//
// 1. Bookmakers' closing odds for every past match are turned into the goal
//    rates they imply ("the market expected 1.9 v 0.8"), and attack and defence
//    ratings are fitted to those. Closing odds carry far less noise than goals.
// 2. clubFactors.js moves the ratings by what they miss: chances created and
//    allowed, form, what is at stake, tired legs. That is our own prediction.
// 3. Once odds for the match are out they lead, because they are better than
//    anything built from past matches. Our own view only nudges them.
//
// Honest reading of the backtest (scripts/backtest-club.mjs): with odds the
// engine is level with the bookmakers' average. Do not promise more than that.

import fs from 'node:fs';
import { generateProbabilities, poissonPMF } from './poissonCore.js';
import { adjust } from './clubFactors.js';

export const CLUB_MODEL_VERSION = 'club-engine-v2';

const WEIGHTS = JSON.parse(fs.readFileSync(new URL('../config/clubFactors.json', import.meta.url), 'utf8'));
const RHO = -0.06;          // Dixon-Coles low-score correction
const HALF_LIFE_DAYS = 80;  // a match this old counts half
const PRIOR = 0.3;          // goals' worth of "average team" every rating starts with
const NEWCOMER = [0.85, 1.15]; // attack, defence of a side with no matches in this division
const TOO_CLOSE = 40;       // no result reaches this chance: too close to call

/** Decimal odds → probabilities, bookmaker margin removed (power method). */
export function devig(odds) {
  if (!odds?.length || odds.some(o => !(o > 1))) return null;
  const q = odds.map(o => 1 / o);
  let lo = 0.5, hi = 2;
  for (let i = 0; i < 40; i++) {
    const k = (lo + hi) / 2;
    if (q.reduce((sum, x) => sum + x ** k, 0) > 1) lo = k; else hi = k;
  }
  return q.map(x => x ** ((lo + hi) / 2));
}

// [home, draw, away, over 2.5] for two goal rates.
// Same maths as generateProbabilities, unrounded, because the solver needs slopes.
const N = 11;
const ph = new Float64Array(N), pa = new Float64Array(N);
function outcomes(lh, la) {
  ph[0] = Math.exp(-lh); pa[0] = Math.exp(-la);
  for (let i = 1; i < N; i++) { ph[i] = ph[i - 1] * lh / i; pa[i] = pa[i - 1] * la / i; }
  let home = 0, draw = 0, away = 0, over = 0;
  for (let h = 0; h < N; h++) {
    for (let a = 0; a < N; a++) {
      let p = ph[h] * pa[a];
      if (h < 2 && a < 2) p *= h === 0 ? (a === 0 ? 1 - lh * la * RHO : 1 + lh * RHO) : (a === 0 ? 1 + la * RHO : 1 - RHO);
      if (h > a) home += p; else if (h === a) draw += p; else away += p;
      if (h + a > 2) over += p;
    }
  }
  const sum = home + draw + away;
  return [home / sum, draw / sum, away / sum, over / sum];
}

/** Goal rates [home, away] that best explain 1X2 (and over 2.5) probabilities. */
export function impliedGoals(p1x2, pOver = null) {
  if (!p1x2) return null;
  const target = pOver == null ? p1x2 : [...p1x2, pOver];
  let lh = 1.5, la = 1.2;
  for (let step = 0; step < 12; step++) { // Gauss-Newton on the log rates
    const eps = 1e-4;
    const now = outcomes(lh, la), dH = outcomes(lh * (1 + eps), la), dA = outcomes(lh, la * (1 + eps));
    let a = 1e-9, b = 0, c = 1e-9, u = 0, v = 0;
    target.forEach((t, i) => {
      const x = (dH[i] - now[i]) / eps, y = (dA[i] - now[i]) / eps, r = t - now[i];
      a += x * x; b += x * y; c += y * y; u += x * r; v += y * r;
    });
    const det = a * c - b * b;
    const clamp = (s) => Math.max(-0.5, Math.min(0.5, s));
    const sh = clamp((c * u - b * v) / det), sa = clamp((a * v - b * u) / det);
    lh *= Math.exp(sh); la *= Math.exp(sa);
    if (Math.abs(sh) + Math.abs(sa) < 1e-6) break;
  }
  return [lh, la];
}

/** Goal rates implied by one match's odds: { odds: [h, d, a], ou: [over, under] }. */
export function marketGoals({ odds, ou } = {}) {
  return impliedGoals(devig(odds), devig(ou)?.[0] ?? null);
}

/**
 * Fit one division's ratings.
 * @param {Array<{day:number, home:string, away:string, goals:[number,number]}>} matches
 *        goals = the market-implied goal rates of a past match
 * @param {number} today - day number; only earlier matches are used
 * @returns {{base:[number,number], teams:Object<string,[number,number]>}}
 */
export function fitRatings(matches, today) {
  const rows = matches.filter(m => m.goals && m.day < today)
    .map(m => ({ ...m, w: Math.exp(-Math.LN2 * (today - m.day) / HALF_LIFE_DAYS) }));
  const teams = {};
  for (const m of rows) { teams[m.home] ||= [1, 1]; teams[m.away] ||= [1, 1]; }
  let [bh, ba] = [1.5, 1.2];

  // Home goals come from the home attack against the away defence, and the other
  // way round. Solve attack (0) given defence, then defence (1) given attack.
  const solve = (side) => {
    const num = {}, den = {};
    for (const t in teams) num[t] = den[t] = PRIOR;
    for (const { home, away, goals, w } of rows) {
      const [x, y] = side === 0 ? [home, away] : [away, home];
      num[x] += w * goals[0]; den[x] += w * bh * teams[y][1 - side];
      num[y] += w * goals[1]; den[y] += w * ba * teams[x][1 - side];
    }
    for (const t in teams) teams[t][side] = num[t] / den[t];
  };
  for (let i = 0; i < 25; i++) {
    solve(0); solve(1);
    let gh = 0, eh = 0, ga = 0, ea = 0;
    for (const { home, away, goals, w } of rows) {
      gh += w * goals[0]; eh += w * teams[home][0] * teams[away][1];
      ga += w * goals[1]; ea += w * teams[away][0] * teams[home][1];
    }
    if (eh && ea) { bh = gh / eh; ba = ga / ea; }
  }
  return { base: [bh, ba], teams };
}

/** Goal rates [home, away] from fitted ratings. */
export function ratingGoals({ base, teams }, home, away) {
  const [ah, dh] = teams[home] || NEWCOMER, [aa, da] = teams[away] || NEWCOMER;
  return [base[0] * ah * da, base[1] * aa * dh];
}

/**
 * The prediction for one match, in plain numbers that can be stored and shown later.
 * @param {[number,number]} ratings - goal rates from ratingGoals()
 * @param {Object} factors - from situation(), each side with its formOf()
 * @param {[number,number]|null} market - goal rates from pre-match odds, when out
 * @returns {{goals, own, market, effects, corrections}} goals = the prediction, own = ours without the odds,
 *          effects = what moved our own, corrections = what moved the bookmakers' number
 */
export function predictClub(ratings, factors, market = null, weights = WEIGHTS) {
  const { goals: own, effects } = adjust(ratings, factors, weights.alone);
  if (!market) return { goals: own, own, market: null, effects, corrections: [] };
  const side = (key, i) => ({ ...factors[key], rating: Math.log(ratings[i] / market[i]) });
  const { goals, effects: corrections } = adjust(market, { ...factors, home: side('home', 0), away: side('away', 1) }, weights.withOdds);
  return { goals, own, market, effects, corrections };
}

const probs = (goals) => (goals ? generateProbabilities(goals[0], goals[1], RHO).probabilities : null);

/**
 * Everything the pages show about a prediction. The first score is the one we
 * put our name to: the likeliest that fits the result we predict. (The likeliest
 * of all is 1-1 in most matches, whoever is better.) When no result stands out,
 * it is the likeliest score of all. The rest follow by chance.
 */
export function describeCall({ goals, own = null, market = null }) {
  const view = generateProbabilities(goals[0], goals[1], RHO);
  const { home, draw, away } = view.probabilities;
  const top = Math.max(home, draw, away), tooClose = top < TOO_CLOSE;
  const fits = (s) => (top === home ? s.home > s.away : top === away ? s.home < s.away : s.home === s.away);
  const ours = view.matrix.find(s => tooClose || fits(s));
  const others = view.matrix.filter(s => s !== ours).slice(0, 7);
  return {
    ...view,
    topScorelines: [ours, ...others].map(s => ({ ...s, score: `${s.home}-${s.away}` })),
    tooClose,
    model: CLUB_MODEL_VERSION,
    modelProbs: probs(own),
    marketProbs: probs(market),
  };
}

// ─── In play ────────────────────────────────────────────────────────

// Measured by scripts/backtest-club.mjs: goals before half time, and how a side
// scores after it when it trails (-) or leads (+), against its rate before kickoff.
const FIRST_HALF = 0.44;
const BY_LEAD = { '-3': 1.148, '-2': 1.105, '-1': 1.077, 0: 0.968, 1: 0.946, 2: 0.966, 3: 1.009 };
// Vecer, Kopriva and Ichiba (2009): ten men score at 2/3 of their rate, the other side at 5/4.
const TEN_MEN = 2 / 3, AGAINST_TEN = 5 / 4;

/**
 * Chances while a match is on: what we expected before kickoff, for the time that is left.
 * @param {{goals:[number,number], score:[number,number], minute:number, reds?:[number,number]}} m
 */
export function liveChances({ goals, score, minute, reds = [0, 0] }) {
  // Two minutes are added to the first half and five to the second, on average.
  const left = minute < 45 ? 1 - FIRST_HALF * minute / 47 : (1 - FIRST_HALF) * (95 - Math.min(minute, 90)) / 50;
  const [home, away] = goals.map((rate, i) => {
    const lead = Math.max(-3, Math.min(3, score[i] - score[1 - i]));
    const mean = rate * left * BY_LEAD[lead] * TEN_MEN ** reds[i] * AGAINST_TEN ** reds[1 - i];
    return Array.from({ length: 11 }, (_, k) => poissonPMF(k, mean));
  });
  const p = [0, 0, 0];
  home.forEach((x, h) => away.forEach((y, a) => {
    const diff = score[0] + h - score[1] - a;
    p[diff > 0 ? 0 : diff === 0 ? 1 : 2] += x * y;
  }));
  const [h, d, a] = p.map(x => Math.round(1000 * x / (p[0] + p[1] + p[2])) / 10);
  return { home: h, draw: d, away: a };
}

/** Minute of a match in play. Our score source has none, so it is worked out from the kickoff time. */
export function minuteOf({ status, minute, date }, now = Date.now()) {
  if (status === 'PAUSED') return 45;
  if (minute) return minute;
  const gone = Math.max(1, Math.floor((now - new Date(date)) / 60000) + 1);
  return gone <= 62 ? Math.min(gone, 45) : Math.min(gone - 17, 90); // half time and the minutes added before it
}
