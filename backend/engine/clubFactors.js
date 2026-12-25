// ─── MATCH FACTORS ──────────────────────────────────────────────────
// What team ratings and bookmakers' odds can miss about one match: chances a
// side creates but doesn't finish, a side with nothing left to play for, tired
// legs. scripts/backtest-club.mjs measures what each one is worth and writes the
// weights to config/clubFactors.json. Everything here is known before kickoff.

// ─── Chances ────────────────────────────────────────────────────────
// How many chances a side creates and allows against what the closing odds
// expected of it. Goals would add nothing: in the backtest they made it worse.

const HALF_LIFE_DAYS = 90;
const PRIOR = 4;               // expected goals' worth of "exactly as expected" every side starts with
export const GOALS_PER_SHOT = 0.305;  // goals per shot on target, 2013 to 2018
const LEAGUE_MEMORY = 0.997;   // per match; finishing drifts a little from season to season

const NOTHING = { chances: 0, leaky: 0 };

export const emptyForm = () => ({ goals: 400, chances: 400, teams: {} });

/** One side's form on a given day: 0.1 = ten percent more than the odds expected. */
export function formOf(form, team, day) {
  const t = form.teams[team];
  if (!t) return NOTHING;
  const k = Math.exp(-Math.LN2 * (day - t.day) / HALF_LIFE_DAYS);
  return {
    chances: k * (t.made - t.expected) / (k * t.expected + PRIOR),
    leaky: k * (t.allowed - t.feared) / (k * t.feared + PRIOR),
  };
}

/**
 * Learn from a played match. Call in date order.
 * @param {{day, home, away, score, stats, goals}} m - stats.shots on target; goals = what the closing odds expected
 * @returns {{home: Object, away: Object}} how much each side's form moved
 */
export function addMatch(form, m) {
  const { shots } = m.stats;
  const perShot = GOALS_PER_SHOT * form.goals / form.chances;
  const made = shots ? shots.map(s => s * perShot) : m.score;
  const change = {};
  for (const [side, team, i] of [['home', m.home, 0], ['away', m.away, 1]]) {
    const before = formOf(form, team, m.day);
    const t = form.teams[team] ||= { day: m.day, made: 0, expected: 0, allowed: 0, feared: 0 };
    const k = Math.exp(-Math.LN2 * (m.day - t.day) / HALF_LIFE_DAYS);
    t.day = m.day;
    t.made = k * t.made + made[i];
    t.expected = k * t.expected + m.goals[i];
    t.allowed = k * t.allowed + made[1 - i];
    t.feared = k * t.feared + m.goals[1 - i];
    const after = formOf(form, team, m.day);
    change[side] = { chances: after.chances - before.chances, leaky: after.leaky - before.leaky };
  }
  if (shots) {
    form.goals = LEAGUE_MEMORY * form.goals + m.score[0] + m.score[1];
    form.chances = LEAGUE_MEMORY * form.chances + GOALS_PER_SHOT * (shots[0] + shots[1]);
  }
  return change;
}

// ─── Table and calendar ─────────────────────────────────────────────

// The last place that wins, or keeps, something: title, Champions League, Europe.
// In the Championship: title, promotion, play-offs. The relegation line is added per league.
export const PLACES = { default: [1, 4, 6], ELC: [1, 2, 6] };
const FINAL_ROUNDS = 8;
export const AVERAGE_FORM = 0.45; // share of the points an average side takes

function tableOf(played) {
  const rows = {};
  for (const { home, away, score: [h, a] } of played) {
    for (const [team, scored, conceded] of [[home, h, a], [away, a, h]]) {
      const r = rows[team] ||= { team, played: 0, points: 0, diff: 0 };
      r.played++;
      r.diff += scored - conceded;
      r.points += scored > conceded ? 3 : scored === conceded ? 1 : 0;
    }
  }
  return Object.values(rows).sort((a, b) => b.points - a.points || b.diff - a.diff);
}

/** Can a side still move across a place that matters, and is one win enough? */
function stakesOf(team, table, places) {
  const at = table.findIndex(r => r.team === team), n = table.length;
  if (at < 0 || n < 16) return { idle: 0, mustWin: 0 };
  const { points, played } = table[at];
  const left = 2 * (n - 1) - played;
  if (left > FINAL_ROUNDS || left < 1) return { idle: 0, mustWin: 0 }; // too early, or a play-off
  const gaps = [...places, n - 3].map(p => Math.abs(at < p ? points - table[p].points : table[p - 1].points - points));
  const gap = Math.min(...gaps);
  return { idle: +(gap > 3 * left), mustWin: +(gap <= 3 * left && gap <= 3) };
}

/**
 * What the table and the calendar say about a match.
 * @param {{day, home, away}} match
 * @param {Array<{day, home, away, score}>} league - the league's matches this season; score null when not played yet
 * @param {Object<string, number[]>} europe - team → days of its European matches
 * @param {number[]} places - from PLACES
 */
export function situation(match, league, europe = {}, places = PLACES.default) {
  const earlier = league.filter(m => m.day < match.day);
  const played = earlier.filter(m => m.score);
  const table = tableOf(played);

  const side = (team) => {
    const own = (m) => m.home === team || m.away === team;
    const leagueDays = earlier.filter(own).map(m => m.day);
    const nights = (europe[team] || []).filter(d => d < match.day);
    const ago = [...leagueDays, ...nights].map(d => match.day - d);
    const last = played.filter(own).sort((a, b) => b.day - a.day).slice(0, 5);
    const points = last.reduce((sum, m) => {
      const diff = (m.score[0] - m.score[1]) * (m.home === team ? 1 : -1);
      return sum + (diff > 0 ? 3 : diff === 0 ? 1 : 0);
    }, 0);
    return {
      sinceLeague: match.day - Math.max(...leagueDays),
      form: last.length === 5 ? points / 15 - AVERAGE_FORM : 0,
      ...stakesOf(team, table, places),
      europe: +nights.some(d => match.day - d <= 4),
      tired: +ago.some(d => d <= 3),
      crowded: +(ago.filter(d => d <= 14).length >= 4),
    };
  };
  const { sinceLeague: h, ...home } = side(match.home), { sinceLeague: a, ...away } = side(match.away);
  const month = new Date(match.day * 86400000).getUTCMonth();
  return {
    home, away,
    afterBreak: +(h >= 12 && a >= 12 && h < 40),
    spring: +[3, 4, 5].includes(month),
    winter: +[11, 0, 1].includes(month),
  };
}

/** What situation() says about a match, with both sides' form added. Teams are named as in `form`. */
export const withForm = (now, form, { home, away, day }) => ({
  ...now,
  home: { ...now.home, ...formOf(form, home, day) },
  away: { ...now.away, ...formOf(form, away, day) },
});

// ─── Weights ────────────────────────────────────────────────────────

// Each factor → its value for the goals of one side. `m` is the whole match, `at` 1 at home and -1 away.
export const COLUMNS = {
  chances: (own) => own.chances,
  leaky: (_, rival) => rival.leaky,
  form: (own) => own.form,
  rivalForm: (_, rival) => rival.form,
  rivalIdle: (_, rival) => rival.idle,
  mustWin: (own) => own.mustWin,
  europe: (own) => own.europe,
  afterBreak: (_, rival, m, at) => at * m.afterBreak, // home advantage shrinks
  rivalTired: (_, rival) => rival.tired,
  crowded: (own) => own.crowded,
  spring: (_, rival, m) => m.spring,
  winter: (_, rival, m) => m.winter,
  rating: (own) => own.rating || 0, // our rating against the odds, when there are odds
};
const valueOf = (column, factors, i) => (i
  ? column(factors.away, factors.home, factors, -1)
  : column(factors.home, factors.away, factors, 1));

/** Move two goal rates by the factors. Effects are on a log scale: 0.05 = 5% more goals. */
export function adjust(goals, factors, weights) {
  const effects = [];
  const moved = goals.map((rate, i) => {
    let sum = weights.level[i];
    for (const key in COLUMNS) {
      const value = valueOf(COLUMNS[key], factors, i), effect = (weights[key] || 0) * value;
      if (!effect) continue;
      effects.push({ key, side: i ? 'away' : 'home', value, effect });
      sum += effect;
    }
    return rate * Math.exp(sum);
  });
  return { goals: moved, effects };
}

/**
 * Learn the weights from played matches: a Poisson regression that starts from
 * each match's goal rates and explains the goals that were really scored.
 * @param {Array<{rates:[number,number], factors:Object, score:[number,number]}>} matches
 * @param {number} ridge - pulls weights the data cannot support towards zero
 * @returns {{weights: Object, z: Object}} z = weight / standard error
 */
export function fitWeights(matches, ridge, columns = COLUMNS) {
  const keys = Object.keys(columns), size = 2 + keys.length;
  const rows = matches.flatMap(({ rates, factors, score }) => [0, 1].map(i => {
    const x = new Float64Array(size);
    x[i] = 1;
    keys.forEach((key, k) => { x[2 + k] = valueOf(columns[key], factors, i); });
    return { x, rate: rates[i], goals: score[i] };
  }));
  const pull = (i) => (i < 2 ? 1e-6 : ridge);
  const b = new Float64Array(size);
  let inverse;
  for (let round = 0; round < 8; round++) { // Newton's method
    const slope = Array.from(b, (v, i) => -pull(i) * v);
    const bend = Array.from(b, (_, i) => Array.from(b, (_, j) => (i === j ? pull(i) : 0)));
    for (const { x, rate, goals } of rows) {
      let sum = 0;
      for (let i = 0; i < size; i++) sum += b[i] * x[i];
      const expected = rate * Math.exp(sum);
      for (let i = 0; i < size; i++) {
        if (!x[i]) continue;
        slope[i] += x[i] * (goals - expected);
        for (let j = 0; j < size; j++) bend[i][j] += x[i] * x[j] * expected;
      }
    }
    inverse = invert(bend);
    const step = inverse.map(r => r.reduce((s, v, j) => s + v * slope[j], 0));
    step.forEach((s, i) => { b[i] += s; });
    if (Math.max(...step.map(Math.abs)) < 1e-7) break;
  }
  const named = (value) => Object.fromEntries(keys.map((key, k) => [key, value(2 + k)]));
  return { weights: { level: [b[0], b[1]], ...named(i => b[i]) }, z: named(i => b[i] / Math.sqrt(inverse[i][i])) };
}

function invert(m) {
  const n = m.length;
  const a = m.map((r, i) => [...r, ...r.map((_, j) => +(i === j))]);
  for (let i = 0; i < n; i++) {
    const pivot = a[i][i];
    for (let j = 0; j < 2 * n; j++) a[i][j] /= pivot;
    for (let r = 0; r < n; r++) {
      const f = a[r][i];
      if (r === i || !f) continue;
      for (let j = 0; j < 2 * n; j++) a[r][j] -= f * a[i][j];
    }
  }
  return a.map(r => r.slice(n));
}
