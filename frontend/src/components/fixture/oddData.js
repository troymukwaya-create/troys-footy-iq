// ─── FIXTURE-CARD DATA HELPERS ──────────────────────────────────────
// Pure helpers for the re-imagined fixture cards, ported from the Claude
// Design "Fixture Cards" exploration (data.js). Outcome / verdict / brier
// mirror backend/engine/grading.js (22 / 13 thresholds) so a card never
// disagrees with the ledger or the settled receipt.

import { matchSeam } from '../../constants/nationColors.js';

// 3-letter code for the diagonal-seam crest. National sides use their
// standard FIFA-ish code; everything else falls back to its first three
// letters — readable, and never a random palette glitch.
const NATION_CODE = {
  Brazil: 'BRA', Serbia: 'SRB', France: 'FRA', England: 'ENG', Spain: 'ESP',
  Morocco: 'MAR', Argentina: 'ARG', Netherlands: 'NED', Portugal: 'POR', Germany: 'GER',
  Mexico: 'MEX', Belgium: 'BEL', Croatia: 'CRO', Italy: 'ITA', Uruguay: 'URU',
  Colombia: 'COL', Switzerland: 'SUI', Denmark: 'DEN', Japan: 'JPN', USA: 'USA',
  'United States': 'USA', Senegal: 'SEN', Nigeria: 'NGA', Egypt: 'EGY', Ghana: 'GHA',
  'South Korea': 'KOR', 'Korea Republic': 'KOR', Iran: 'IRN', Australia: 'AUS',
  Canada: 'CAN', Ecuador: 'ECU', Qatar: 'QAT', 'Saudi Arabia': 'KSA', Poland: 'POL',
  Austria: 'AUT', Norway: 'NOR', Sweden: 'SWE', Scotland: 'SCO', Wales: 'WAL',
  'Czech Republic': 'CZE', Czechia: 'CZE', Turkey: 'TUR', 'Türkiye': 'TUR', Greece: 'GRE',
  'South Africa': 'RSA', Peru: 'PER', Chile: 'CHI', Paraguay: 'PAR', 'Ivory Coast': 'CIV',
  Uzbekistan: 'UZB', Jordan: 'JOR', Panama: 'PAN', 'Costa Rica': 'CRC',
};

export function teamCode(name) {
  if (!name) return '';
  if (NATION_CODE[name]) return NATION_CODE[name];
  const alpha = String(name).replace(/[^A-Za-z]/g, '');
  return (alpha || String(name)).slice(0, 3).toUpperCase();
}

// The three chances as whole numbers that add up to 100: both teams keep their
// own rounding and the draw takes the leftover point (engine/grading.js does the same).
export function chances(p) {
  const home = Math.round(p.home), away = Math.min(100 - home, Math.round(p.away));
  return { home, draw: 100 - home - away, away };
}

// "Today", "Tomorrow", "Yesterday" or "Saturday 26 December" (short: "Sat 26 Dec"), in the visitor's time zone
export function dayLabel(date, style = 'long') {
  const midnight = (d) => new Date(d).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(date) - midnight(Date.now())) / 86400000);
  return { 0: 'Today', 1: 'Tomorrow', [-1]: 'Yesterday' }[days]
    || new Date(date).toLocaleDateString('en-GB', { weekday: style, day: 'numeric', month: style });
}

// Matches in the given order, split into [day, matches] groups
export function byDay(fixtures) {
  const days = new Map();
  for (const f of fixtures) days.set(dayLabel(f.date), [...(days.get(dayLabel(f.date)) || []), f]);
  return [...days];
}

// model's predicted outcome from the probabilities (expects 0-100)
export function pickOutcome(p) {
  if (p.home >= p.draw && p.home >= p.away) return 'home';
  if (p.draw >= p.away) return 'draw';
  return 'away';
}

// actual outcome from a scoreline
export function resultOutcome(s) {
  if (s.home > s.away) return 'home';
  if (s.home < s.away) return 'away';
  return 'draw';
}

// Verdict tier comparing pick vs result — graded by the probability we gave
// the actual result, not a binary did-the-favourite-win (mirrors grading.js).
export function verdict(prob, score) {
  const pick = pickOutcome(prob);
  const actual = resultOutcome(score);
  const pa = prob[actual] || 0; // 0-100
  if (actual === pick) return { tier: 'ON_READ', label: 'Called it', sym: '✓', color: '#22C55E', bg: 'rgba(34,197,94,0.14)' };
  if (pa >= 22) return { tier: 'IN_RANGE', label: 'Not called', sym: '≈', color: '#AAB2C0', bg: 'rgba(138,148,166,0.14)' };
  if (pa >= 13) return { tier: 'AGAINST', label: 'Not called', sym: '±', color: '#EAB308', bg: 'rgba(234,179,8,0.14)' };
  return { tier: 'MISSED', label: 'Missed', sym: '✕', color: '#EF4444', bg: 'rgba(239,68,68,0.14)' };
}

// One plain sentence about what the numbers say. The bar next to it has the percentages.
export function matchRead({ prob, home, away, over25, tooClose }) {
  if (!prob) return null;
  const pick = pickOutcome(prob);
  const [team, p] = pick === 'away' ? [away, prob.away] : [home, prob.home];
  const lead = tooClose ? 'Too close to call'
    : pick === 'draw' ? 'A draw is the likeliest single result'
    : p >= 65 ? `${team} are strong favourites`
    : p >= 50 ? `${team} are favourites, but fail to win ${100 - p} times in 100`
    : `${team} are slight favourites`;
  const goals = over25 >= 57 ? '. Goals look likely' : over25 != null && over25 <= 43 ? '. Goals look scarce' : '';
  return lead + goals;
}

// The line under a card's bar: what we expect, or what has changed since kickoff.
export function cardText(v) {
  if (v.state !== 'live') return `${matchRead(v)}. ${v.tooClose ? 'Likeliest score' : 'Our score:'} ${v.ourScore}.`;
  if (!v.now) return 'Our chances before kickoff.';
  const pick = pickOutcome(v.prob);
  return `Chances now. Before kickoff we gave ${{ home: v.home, draw: 'the draw', away: v.away }[pick]} ${v.prob[pick]}%.`;
}

// Map the app's real fixture shape onto the design's state-view (`v`) that the
// VersusHero / ProbViz primitives consume. One adapter for every match surface.
export function fixtureView(fixture) {
  if (!fixture) return null;
  const status = fixture.status || 'SCHEDULED';
  const state = (status === 'IN_PLAY' || status === 'PAUSED') ? 'live'
    : (status === 'FINISHED' || status === 'FT' || status === 'AWARDED') ? 'settled' : 'upcoming';

  const p = fixture.probability?.probabilities;
  const prob = p ? chances(p) : null;

  const rs = fixture.score;
  const hasScore = rs && rs.home != null && rs.away != null;
  const score = (hasScore && (state === 'live' || state === 'settled')) ? { home: rs.home, away: rs.away } : null;

  // National sides show their flag, clubs their badge.
  const national = ['WC', 'EC', 'FR'].includes(fixture.league?.code);

  const kickoff = fixture.date
    ? new Date(fixture.date).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    : '';

  return {
    home: fixture.homeTeam?.name,
    away: fixture.awayTeam?.name,
    league: fixture.league?.name || '',
    stage: fixture.stage || fixture.league?.round || '',
    kickoff,
    when: fixture.date ? `${new Date(fixture.date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}, ${kickoff}` : '',
    state,
    prob,
    risk: (fixture.probability?.riskLevel || '').toUpperCase() || null,
    over25: fixture.probability?.overUnder?.over25,
    score,
    clock: fixture.live?.label || null,
    now: fixture.live?.chances ? chances(fixture.live.chances) : null,
    ourScore: fixture.probability?.topScorelines?.[0]?.score || null,
    tooClose: !!fixture.probability?.tooClose,
    homeForm: fixture.homeTeam?.form || fixture.homeForm || null,
    awayForm: fixture.awayTeam?.form || fixture.awayForm || null,
    homeCrest: (!national && fixture.homeTeam?.crest) || null,
    awayCrest: (!national && fixture.awayTeam?.crest) || null,
    homeCode: fixture.homeTeam?.tla || teamCode(fixture.homeTeam?.name),
    awayCode: fixture.awayTeam?.tla || teamCode(fixture.awayTeam?.name),
    pal: matchSeam(fixture.homeTeam?.name, fixture.awayTeam?.name),
  };
}
