// ─── MATCH REVIEW ───────────────────────────────────────────────────
// After a match: was a miss bad luck or a bad call, what turned the match, and
// what the engine changed because of it. Said from the match's own numbers; a
// match without them yet says so.

import { GOALS_PER_SHOT } from './clubFactors.js';
import { describeCall, liveChances } from './clubModel.js';

const CLEAR = 0.5;    // chances worth this many goals more make one side the better one
const FINISHING = 1.2; // goals more or fewer than the chances were worth, to earn a sentence

const SIDES = ['home', 'away'];
const worth = (x) => (Math.round(10 * x) / 10).toFixed(1);
export const owner = (team) => team + (team.endsWith('s') ? "'" : "'s");

/**
 * @param {Object} m
 * @param {string} m.home, m.away - team names
 * @param {[number, number]} m.goals - the goal rates we predicted
 * @param {{home, draw, away}} m.probabilities - the chances we gave
 * @param {[number, number]} m.score - after 90 minutes
 * @param {[number, number]|null} m.half - at half time
 * @param {Object|null} m.stats - from jobs/leagueSync.js: xg, shots, reds, learned
 * @returns {{kind, title, reasons: string[], learned: Array<{side, text}>}}
 */
export function reviewMatch({ home, away, goals, probabilities: p, score, half, stats }) {
  const names = [home, away];
  const pick = p.home >= p.draw && p.home >= p.away ? 0 : p.draw >= p.away ? null : 1; // null: a draw
  const winner = score[0] > score[1] ? 0 : score[0] < score[1] ? 1 : null;
  const right = pick === winner;
  const ours = names[pick];

  // What the chances were worth in goals; shots on target stand in where nobody measures it.
  const made = stats?.xg || stats?.shots?.map(s => s * GOALS_PER_SHOT);
  const better = made && made[0] - made[1];
  const lead = pick === null ? CLEAR - Math.abs(better) : pick ? -better : better; // how well the match fitted our pick
  const kind = !made ? 'waiting'
    : pick === null ? (lead > 0 ? (right ? 'deserved' : 'unlucky') : right ? 'lucky' : 'misjudged')
    : lead >= CLEAR ? (right ? 'deserved' : 'unlucky')
    : lead <= -CLEAR ? (right ? 'lucky' : 'misjudged')
    : right ? 'close' : 'even';
  const title = {
    waiting: right ? 'We were right. The stats will show if it was deserved' : 'Too early to say why',
    deserved: ours ? `We were right, and ${ours} deserved it` : 'We were right: neither side was better',
    close: 'We were right, in an even match',
    lucky: 'We were right, with some luck',
    unlucky: ours ? `${ours} had the better chances and didn't win` : 'An even match that still found a winner',
    even: 'The chances were even, and it went the other way',
    misjudged: `${names[better > 0 ? 0 : 1]} were the better side. We got this one wrong`,
  }[kind];

  const reasons = [];
  if (stats?.xg) reasons.push(`${owner(home)} chances were worth ${worth(made[0])} goals, ${owner(away)} ${worth(made[1])}.`);
  else if (made) reasons.push(`Shots on target: ${home} ${stats.shots[0]}, ${away} ${stats.shots[1]}.`);
  if (ours && ['unlucky', 'lucky', 'misjudged'].includes(kind)) {
    reasons.push(`With chances like that ${ours} win about ${Math.round(describeCall({ goals: made.map(x => Math.max(x, 0.05)) }).probabilities[SIDES[pick]])}% of the time.`);
  }

  const events = stats?.events || []; // only from the live feed
  const minuteOfFirst = (types, side) => events.find(e => types.includes(e.type) && e.side === side)?.minute;
  (stats?.reds || []).forEach((n, i) => {
    if (!n) return;
    const from = minuteOfFirst(['red_card', 'second_yellow_card'], SIDES[i]), men = n > 1 ? 'nine' : 'ten';
    reasons.push(`${names[i]} ${from ? `played with ${men} men from the ${from} mark` : `finished with ${men} men`}, which costs a side about a third of its goals.`);
  });
  SIDES.forEach((side, i) => {
    const minute = minuteOfFirst(['penalty_missed'], side);
    if (minute) reasons.push(`${names[i]} missed a penalty (${minute}).`);
  });
  // A late goal that turned the result.
  const last = events.findLast(e => e.score);
  if (last && parseInt(last.minute, 10) >= 85) {
    const by = SIDES.indexOf(last.side), ahead = last.score[by] - last.score[1 - by];
    if (ahead === 0 || ahead === 1) reasons.push(`${owner(names[by])} ${ahead ? 'winner' : 'equaliser'} came late (${last.minute}).`);
  }

  if (ours && half && half[0] !== half[1]) {
    const at = `${half[pick]}-${half[1 - pick]}`, ahead = half[pick] > half[1 - pick];
    const chance = `${Math.round(liveChances({ goals, score: half, minute: 45 })[SIDES[pick]])}%`;
    if (ahead && !right) reasons.push(`${ours} led ${at} at half time, when their chance was ${chance}.`);
    if (!ahead) reasons.push(right ? `${ours} came from ${at} down at half time, when their chance was ${chance}.` : `${ours} were ${at} down at half time, which left them a ${chance} chance.`);
  }

  if (made) {
    const off = score.map((n, i) => Math.abs(n - made[i])), i = off[1] > off[0] ? 1 : 0;
    if (off[i] >= FINISHING) reasons.push(`${names[i]} scored ${score[i] || 'nothing'} from ${stats.xg ? `chances worth ${worth(made[i])} goals` : `${stats.shots[i]} shots on target`}.`);
  } else {
    reasons.push(`Shots and chances reach us one to three days after a match. Then we can say whether this was ${right ? 'deserved' : 'bad luck or a bad call'}.`);
  }

  return { kind, title, reasons, learned: lessons(names, stats?.learned) };
}

/** What the engine expects of both sides from now on, against what it expected before the match. */
function lessons(names, learned) {
  if (!learned) return [];
  return SIDES.flatMap((side, i) => {
    const parts = [['create', learned[side].chances], ['allow', learned[side].leaky]]
      .map(([verb, change]) => [verb, Math.round(100 * change)]).filter(([, n]) => n)
      .map(([verb, n], k) => `${verb} ${Math.abs(n)}% ${n > 0 ? 'more' : 'fewer'}${k ? '' : ' chances'}`);
    return parts.length ? [{ side, text: `We now expect ${names[i]} to ${parts.join(' and ')}.` }] : [];
  });
}

/** The review of a finished match from services/matchStore.js, or null when we had no prediction. */
export function reviewOf(match) {
  const { homeTeam, awayTeam, score, fullTime, halfTime, probability: call, stats, awarded } = match;
  if (!call || awarded || score.home == null) return null;
  return reviewMatch({
    home: homeTeam.name, away: awayTeam.name, goals: call.goals, probabilities: call.probabilities, stats,
    score: [fullTime.home ?? score.home, fullTime.away ?? score.away], // markets and grades go by the 90 minutes
    half: halfTime.home == null ? null : [halfTime.home, halfTime.away],
  });
}
