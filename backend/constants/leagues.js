// In-scope competitions: domestic European leagues + the Champions League.
// Every code below is inside football-data.org's FREE tier ("free forever").
// Europa League and Conference League are deliberately absent — they require
// the paid €49/mo Standard plan. See docs/superpowers/specs/
// 2026-09-02-free-tier-revival-design.md §2.
export const FD_LEAGUES = {
  PL:  { name: 'Premier League',   country: 'England'     },
  PD:  { name: 'La Liga',          country: 'Spain'       },
  BL1: { name: 'Bundesliga',       country: 'Germany'     },
  SA:  { name: 'Serie A',          country: 'Italy'       },
  FL1: { name: 'Ligue 1',          country: 'France'      },
  CL:  { name: 'Champions League', country: 'Europe'      },
  DED: { name: 'Eredivisie',       country: 'Netherlands' },
  PPL: { name: 'Primeira Liga',    country: 'Portugal'    },
  ELC: { name: 'Championship',     country: 'England'     },
};

// football-data.org's short names are good on a card, except these.
// Key: their team id. Names here must match the club colours in the frontend.
export const TEAM_NAMES = {
  351: "Nott'm Forest", 397: 'Brighton', 76: 'Wolves', 1081: 'Preston',
  5: 'Bayern Munich', 1: 'Köln', 7: 'Hamburg', 29: 'Paderborn', 12: 'Werder Bremen', 6: 'Schalke 04',
  7397: 'Como', 454: 'Venezia',
  78: 'Atlético Madrid', 81: 'Barcelona', 77: 'Athletic Club', 559: 'Sevilla', 5335: 'Racing Santander',
  523: 'Lyon', 529: 'Rennes', 546: 'Lens', 532: 'Angers',
  1920: 'Fortuna Sittard', 680: 'ADO Den Haag', 718: 'Go Ahead Eagles', 6806: 'Sparta Rotterdam', 684: 'PEC Zwolle',
  582: 'Estoril', 9136: 'Estrela Amadora', 1903: 'Benfica', 5527: 'Académico Viseu', 5529: 'Nacional',
  1899: 'AEK Athens', 7509: 'Slovan Bratislava', 1887: 'Shakhtar Donetsk', 10233: 'Sabah',
};

// API-Football is no longer used. It existed only to gap-fill Eredivisie and
// Primeira Liga, which football-data.org's free tier now covers directly.
// Kept as an empty object so existing importers keep working.
export const APF_LEAGUES = {};
