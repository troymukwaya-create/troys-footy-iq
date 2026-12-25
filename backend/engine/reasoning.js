// ─── PREDICTION REASONING ("Why this prediction") ───────────────────
// Turns the model's internal factors into plain-language reasons a casual
// fan understands: "X is favoured BECAUSE ...". Works for both club and
// national teams. Each reason = { key, favors: 'home'|'away'|'even', text }.

const pct = (n) => Math.round(Number(n) || 0);

export function buildReasoning({ homeName, awayName, prediction, homeStats, awayStats, h2h }) {
  const reasons = [];
  const p = prediction?.probabilities || {};
  const favoured = (p.home >= p.draw && p.home >= p.away) ? 'home'
    : (p.away >= p.draw && p.away >= p.home) ? 'away' : 'even';
  const favName = favoured === 'home' ? homeName : favoured === 'away' ? awayName : null;

  // 1. Strength — Elo for national teams (host advantage flagged separately)
  const ns = prediction?.nationalStrength;
  if (ns && ns.homeElo && ns.awayElo) {
    const diff = ns.homeElo - ns.awayElo;
    if (Math.abs(diff) >= 25) {
      const stronger = diff > 0 ? homeName : awayName;
      reasons.push({ key: 'strength', favors: diff > 0 ? 'home' : 'away',
        text: `${stronger} are the stronger side on ranking & form (Elo ${Math.max(ns.homeElo, ns.awayElo)} vs ${Math.min(ns.homeElo, ns.awayElo)}).` });
    } else {
      reasons.push({ key: 'strength', favors: 'even',
        text: `Closely matched on strength (Elo ${ns.homeElo} vs ${ns.awayElo}).` });
    }
    if (ns.neutral === false) {
      reasons.push({ key: 'home', favors: 'home', text: `${homeName} have home advantage as a host nation.` });
    }
  }

  // 2. Recent form
  const fmt = (s) => (s?.form && s.form !== 'N/A') ? s.form.split('').slice(0, 5).join('-') : null;
  const hf = fmt(homeStats), af = fmt(awayStats);
  if (hf) reasons.push({ key: 'form', favors: 'home', text: `${homeName}, latest results first: ${hf}.` });
  if (af) reasons.push({ key: 'form', favors: 'away', text: `${awayName}, latest results first: ${af}.` });

  // 3. Goals (attack / defence)
  if (homeStats?.avgGoalsFor != null && awayStats?.avgGoalsFor != null) {
    const span = homeStats.played && homeStats.played === awayStats.played ? `in their last ${homeStats.played}` : 'in recent matches';
    reasons.push({ key: 'goals', favors: 'even',
      text: `Goals per match ${span}: ${homeName} score ${homeStats.avgGoalsFor} and concede ${homeStats.avgGoalsAgainst}, ${awayName} score ${awayStats.avgGoalsFor} and concede ${awayStats.avgGoalsAgainst}.` });
  }

  // 3b. Defensive record (clean sheets) — from deep recent form
  for (const [side, st, name] of [['home', homeStats, homeName], ['away', awayStats, awayName]]) {
    if (st && st.cleanSheets != null && st.played >= 4 && st.cleanSheets >= Math.ceil(st.played / 2)) {
      reasons.push({ key: 'defense', favors: side, text: `${name} kept ${st.cleanSheets} clean sheets in their last ${st.played}.` });
    }
  }

  // 4. Head-to-head
  if (h2h?.totalMatches > 1) { // a single meeting is covered by "Last meeting" below
    const hw = h2h.homeWins || 0, aw = h2h.awayWins || 0, dr = h2h.draws || 0, tot = h2h.totalMatches;
    const won = (n) => (n === tot ? `the last ${tot}` : `${n} of the last ${tot}`);
    if (hw > aw) reasons.push({ key: 'h2h', favors: 'home', text: `${homeName} won ${won(hw)} meetings.` });
    else if (aw > hw) reasons.push({ key: 'h2h', favors: 'away', text: `${awayName} won ${won(aw)} meetings.` });
    else reasons.push({ key: 'h2h', favors: 'even', text: `Level over the last ${tot} meetings: ${hw} wins each, ${dr} drawn.` });
  }

  // 4b. Last meeting result (often the most telling single data point)
  if (h2h?.matches?.length) {
    const lm = h2h.matches[0];
    if (lm.homeGoals != null && lm.awayGoals != null) {
      const yr = lm.date ? new Date(lm.date).getFullYear() : '';
      reasons.push({ key: 'h2h-last', favors: 'even', text: `Last meeting: ${lm.home} ${lm.homeGoals}-${lm.awayGoals} ${lm.away}${yr ? ` (${yr})` : ''}.` });
    }
  }

  // 5. Where the bookmakers stand
  const mk = prediction?.marketProbs, ve = prediction?.valueEdges;
  if (mk && ve && favName) {
    const theirs = mk.home >= mk.draw && mk.home >= mk.away ? 'home' : mk.away >= mk.draw ? 'away' : 'draw';
    const edge = Math.round(ve[favoured]);
    if (theirs !== favoured) reasons.push({ key: 'market', favors: theirs === 'draw' ? 'even' : theirs, text: `The bookmakers lean the other way, towards ${{ home: homeName, away: awayName, draw: 'a draw' }[theirs]}.` });
    else if (Math.abs(edge) >= 4) reasons.push({ key: 'market', favors: favoured, text: `The bookmakers also have ${favName} as favourites, ${Math.abs(edge)} points ${edge > 0 ? 'lower' : 'higher'} than we do.` });
    else reasons.push({ key: 'market', favors: favoured, text: `The bookmakers also have ${favName} as favourites.` });
  }

  // 6. Most likely scoreline
  const top = prediction?.topScorelines?.[0];
  if (top) reasons.push({ key: 'scoreline', favors: 'even', text: `Most likely score: ${top.score} (${pct(top.probability)}%).` });

  return {
    favoured,
    favName,
    headline: favName ? `Why ${favName} ${pct(p[favoured])}%` : 'Why it is this close',
    reasons,
  };
}

export default { buildReasoning };
