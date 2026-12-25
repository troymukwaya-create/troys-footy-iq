// ─── CLUB MODEL ─────────────────────────────────────────────────────
// Predictions for the domestic leagues, built on free data only.
//
// 1. Bookmakers' closing odds for every past match are turned into the goal
//    rates they imply ("the market expected 1.9 v 0.8").
// 2. Attack and defence ratings are fitted to those rates, recent matches
//    counting most. Closing odds carry far less noise than goals: in the
//    backtest they beat goals, shots and shots on target, and adding any of
//    those on top did not help.
// 3. When odds for the upcoming match are out, the rating's goal rates are
//    blended with the ones those odds imply.
//
// Honest reading of the backtest (scripts/backtest-club.mjs): the blend is
// level with the bookmakers' average. It does not beat it.

import { generateProbabilities } from './poissonCore.js';

export const CLUB_MODEL_VERSION = 'club-ratings-market-v1';

const RHO = -0.06;          // Dixon-Coles low-score correction
const HALF_LIFE_DAYS = 80;  // a match this old counts half
const PRIOR = 0.3;          // goals' worth of "average team" every rating starts with
const MARKET_WEIGHT = 0.7;  // share of the blend taken from pre-match odds
const NEWCOMER = [0.85, 1.15]; // attack, defence of a side with no matches in this division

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

const probs = (goals) => goals && generateProbabilities(goals[0], goals[1], RHO).probabilities;

/**
 * The published prediction for one match.
 * @param {[number,number]} model - goal rates from the ratings
 * @param {[number,number]|null} market - goal rates from pre-match odds, when out
 */
export function predictClub(model, market = null) {
  const goals = market
    ? model.map((g, i) => Math.exp((1 - MARKET_WEIGHT) * Math.log(g) + MARKET_WEIGHT * Math.log(market[i])))
    : model;
  return {
    ...generateProbabilities(goals[0], goals[1], RHO),
    goals, // unrounded, so a stored prediction can be rebuilt exactly
    model: CLUB_MODEL_VERSION,
    modelProbs: probs(model),
    marketProbs: probs(market),
    marketWeight: market ? MARKET_WEIGHT : 0,
  };
}
