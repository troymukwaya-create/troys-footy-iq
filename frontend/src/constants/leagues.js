// ─── LEAGUES ────────────────────────────────────────────────────────
// Every competition the site follows, in the order it is shown. The codes match
// backend/constants/leagues.js.
const emblem = (file) => `https://crests.football-data.org/${file}.png`;

export const LEAGUES = [
  { code: 'PL', name: 'Premier League', country: 'England', emblem: emblem('PL') },
  { code: 'PD', name: 'La Liga', country: 'Spain', emblem: emblem('laliga') },
  { code: 'BL1', name: 'Bundesliga', country: 'Germany', emblem: emblem('BL1') },
  { code: 'SA', name: 'Serie A', country: 'Italy', emblem: emblem('c111') },
  { code: 'FL1', name: 'Ligue 1', country: 'France', emblem: emblem('FL1') },
  { code: 'CL', name: 'Champions League', country: 'Europe', emblem: emblem('CL') },
  { code: 'ELC', name: 'Championship', country: 'England', emblem: emblem('ELC') },
  { code: 'DED', name: 'Eredivisie', country: 'Netherlands', emblem: emblem('ED') },
  { code: 'PPL', name: 'Primeira Liga', country: 'Portugal', emblem: emblem('PPL') },
];

export const leagueOf = (code) => LEAGUES.find((l) => l.code === code) || null;

// The ratings compare clubs that play each other in one league, so they cannot
// place a Spanish side against an English one.
export const NO_PREDICTIONS = { CL: "We show Champions League fixtures and the table but don't predict them. Our ratings only compare clubs that play in the same league." };
