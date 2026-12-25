// ─── HOW WE GOT TO THE NUMBER ───────────────────────────────────────
// Takes a prediction apart again, in points on the chance of the result we
// predict: from the team ratings to our own number, and from the bookmakers'
// number to the one we go with. Only what really moved a number is listed.

import { AVERAGE_FORM } from './clubFactors.js';
import { describeCall } from './clubModel.js';
import { owner } from './clubReview.js';

const SMALL = 0.25; // points: not worth a line of its own
const TINY = 0.05;  // points: would not show in the numbers

// Each factor in clubFactors.js → whose doing it is, and what to say about it.
const FACT = {
  chances: ['own', 'chances'], leaky: ['rival', 'leaky'], form: ['own', 'form'], rivalForm: ['rival', 'form'],
  rivalIdle: ['rival', 'idle'], mustWin: ['own', 'mustWin'], europe: ['own', 'europe'], rivalTired: ['rival', 'tired'],
  crowded: ['own', 'crowded'], afterBreak: ['match', 'afterBreak'], spring: ['match', 'season'], winter: ['match', 'season'],
  rating: ['match', 'rating'],
};
const more = (v) => `${Math.abs(Math.round(100 * v))}% ${v > 0 ? 'more' : 'fewer'} chances than the odds expect`;
const SAYS = {
  chances: (team, v) => `${team} create ${more(v)}`,
  leaky: (team, v) => `${team} allow ${more(v)}`,
  form: (team, v) => `${team} took ${Math.round(15 * (v + AVERAGE_FORM))} of the last 15 points`,
  idle: (team) => `${team} have nothing left to play for`,
  mustWin: (team) => `${team} are one win away from a place that matters in the table`,
  europe: (team) => `${team} played in Europe in the last four days`,
  tired: (team) => `${team} have had three days' rest at most`,
  crowded: (team) => `At least the fifth match in two weeks for ${team}`,
  afterBreak: () => 'First match after a break, when home advantage is smaller',
  season: () => 'The time of year',
};

// The same facts next to the odds. effect: what it does to the goals of both sides, [home, away].
const CORRECTS = {
  ...SAYS,
  form: (team, v, { gain }) => `The odds make too ${v * gain < 0 ? 'much' : 'little'} of ${owner(team)} recent results`,
  rating: (_, v, { better }) => `Our ratings think more of ${better} than the odds do`,
};

const times = (goals, [h, a]) => [goals[0] * Math.exp(h), goals[1] * Math.exp(a)];
const add = (x, y) => [x[0] + y[0], x[1] + y[1]];
const total = (moves) => moves.reduce((sum, m) => sum + m.points, 0);

/** Effects on goals → what there is to say, each thing once, even when it moves both sides' goals. */
function factsOf(effects, home, away, says) {
  const facts = {};
  for (const { key, side, value, effect } of effects) {
    const [whose, name] = FACT[key];
    const team = whose === 'match' ? '' : (whose === 'own') === (side === 'home') ? home : away;
    const fact = facts[`${name}|${team}`] ||= { key: name, team, value, effect: [0, 0] };
    fact.effect = add(fact.effect, side === 'home' ? [effect, 0] : [0, effect]);
  }
  return Object.values(facts).map(({ key, team, value, effect }) => {
    const lead = effect[0] - effect[1];
    return { key, effect, text: says[key](team, value, { gain: team === away ? -lead : lead, better: lead > 0 ? home : away }) };
  });
}

/** Apply the facts to a pair of goal rates one after the other, the biggest first, so the points add up. */
function steps(goals, facts, chance) {
  const from = chance(goals);
  const alone = (f) => Math.abs(chance(times(goals, f.effect)) - from);
  let at = from;
  return [...facts].sort((a, b) => alone(b) - alone(a)).map(({ key, text, effect }) => {
    goals = times(goals, effect);
    const before = at;
    at = chance(goals);
    return { key, text, points: at - before };
  });
}
const listed = (moves) => moves.filter(m => Math.abs(m.points) >= SMALL);
const rest = (points, least) => (Math.abs(points) >= least ? [{ key: 'rest', text: 'Smaller things', points }] : []);

/**
 * @param {{home: string, away: string, call: Object}} p - call: a prediction as services/matchStore.js returns it
 * @returns {{pick, start, moves, own, market, corrections, final}} own = ours before the odds = start + moves;
 *          market = the bookmakers', final = what we go with = market + corrections. A move: {key, text, points}
 */
export function explain({ home, away, call }) {
  const { probabilities: p, own, market, effects, corrections = [], modelProbs, marketProbs } = call;
  const pick = p.home >= p.draw && p.home >= p.away ? 'home' : p.draw >= p.away ? 'draw' : 'away';
  const chance = (goals) => describeCall({ goals }).probabilities[pick];

  const facts = factsOf(effects, home, away, SAYS);
  const base = times(own, facts.reduce((sum, f) => add(sum, f.effect), [0, 0]).map(x => -x));
  const all = steps(base, facts, chance), big = listed(all);
  const moves = [...big, ...rest(total(all) - total(big), SMALL)];

  const fixes = marketProbs ? listed(steps(market, factsOf(corrections, home, away, CORRECTS), chance)) : [];
  return {
    pick, start: modelProbs[pick] - total(moves), moves,
    own: modelProbs[pick], market: marketProbs?.[pick] ?? null,
    corrections: marketProbs ? [...fixes, ...rest(p[pick] - marketProbs[pick] - total(fixes), TINY)] : [], final: p[pick],
  };
}
