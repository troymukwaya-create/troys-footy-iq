// ─── TEAM COLOURS ───────────────────────────────────────────────────
// Flag colour per nation, and the colours of the two sides of a match
// (club colours live in clubColors.js).

import { CLUB_COLORS } from './clubColors.js';

export const NATION_COLORS = {
  Mexico: '#006847', 'South Africa': '#FFB81C', Brazil: '#FFDF00', Argentina: '#75AADB',
  France: '#0055A4', Spain: '#AA151B', England: '#CE1124', Germany: '#DD0000',
  Portugal: '#006600', Netherlands: '#FF6C00', Belgium: '#FDDA24', Croatia: '#FF0000',
  Italy: '#0066CC', Uruguay: '#5CBFEB', Colombia: '#FCD116', Morocco: '#C1272D',
  Switzerland: '#FF0000', Denmark: '#C8102E', Japan: '#BC002D', USA: '#3C3B6E',
  'United States': '#3C3B6E', Senegal: '#00853F', Nigeria: '#008751', Egypt: '#CE1126',
  Ghana: '#FCD116', 'South Korea': '#0047A0', 'Korea Republic': '#0047A0', Iran: '#239F40',
  Australia: '#FFCD00', Canada: '#FF0000', Ecuador: '#FFDD00', Qatar: '#8A1538',
  'Saudi Arabia': '#006C35', Poland: '#DC143C', Serbia: '#C6363C', Austria: '#ED2939',
  Norway: '#BA0C2F', Sweden: '#FECC00', Scotland: '#0065BF', 'Czech Republic': '#11457E',
  Czechia: '#11457E', Algeria: '#006233', Tunisia: '#E70013', Cameroon: '#007A5E',
  'Ivory Coast': '#FF8200', Paraguay: '#D52B1E', Peru: '#D91023', Chile: '#0039A6',
  Uzbekistan: '#1EB53A', Jordan: '#007A3D', Panama: '#005293', 'Costa Rica': '#002B7F',
  Honduras: '#0073CF', Jamaica: '#009B3A', 'New Zealand': '#00247D', 'Cape Verde': '#003893',
  'DR Congo': '#007FFF', 'Bosnia & Herzegovina': '#002395', Haiti: '#00209F',
  Curacao: '#002B7F', Iraq: '#CE1126', Wales: '#C8102E', Turkey: '#E30A17', Greece: '#0D5EAF',
  // Provider spellings (API-Football)
  'Türkiye': '#E30A17', 'Cape Verde Islands': '#003893', 'Congo DR': '#007FFF',
};

function _rgb(hex) {
  let s = String(hex || '').replace('#', '');
  if (s.length === 3) s = s.replace(/./g, (c) => c + c);
  const n = parseInt(s.slice(0, 6), 16);
  return Number.isNaN(n) ? [100, 116, 139] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function _isLight(hex) { const [r, g, b] = _rgb(hex); return (r * 299 + g * 587 + b * 114) > 140000; }

// WCAG contrast of a colour against the match card background (#14161B)
function onCard(rgb) {
  const lum = (c) => c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  return (lum(rgb) + 0.05) / (lum([20, 22, 27]) + 0.05);
}

// The same colour, raised until it shows as a thin bar on the dark card
// (Tottenham navy becomes royal blue, not invisible).
function barColor(hex) {
  let c = _rgb(hex);
  for (let i = 0; i < 60 && onCard(c) < 3; i++) {
    c = Math.max(...c) < 245 ? c.map((v) => Math.min(255, v * 1.06)) : c.map((v) => v + (255 - v) * 0.06);
  }
  return '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}

// redmean perceptual-ish distance between two hex colours (0 = identical)
export function colorDist(a, b) {
  const [r1, g1, b1] = _rgb(a), [r2, g2, b2] = _rgb(b);
  const rm = (r1 + r2) / 2;
  return Math.sqrt((2 + rm / 256) * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + (2 + (255 - rm) / 256) * (b1 - b2) ** 2);
}

// [first, second] colour of a team: club, then nation, then neutral slate.
function teamColors(name) {
  return CLUB_COLORS[name] || [NATION_COLORS[name] || '#64748B', '#F7F4EE'];
}

// If the two sides look alike, the away team switches to its second colour, as
// it would on the pitch. If that still clashes, the home team switches.
const CLASH = 130;
function apart([h1, h2], [a1, a2]) {
  const pairs = [[h1, a1], [h1, a2], [h2, a1], [h2, a2]];
  return pairs.find(([h, a]) => colorDist(h, a) >= CLASH) || pairs[1];
}

// Colours for the two sides of a match: `seam` fills a half of the tile, `plate`
// picks the halo that keeps the badge visible on it, `bar` is for thin bars and
// text on the dark card (black kits use their second colour there).
export function matchSeam(homeName, awayName) {
  const H = teamColors(homeName), A = teamColors(awayName);
  const bars = ([first, second]) => (Math.max(..._rgb(first)) < 48 ? [second, first] : [first, second]).map(barColor);
  const [home, away] = apart(H, A);
  const [homeBar, awayBar] = apart(bars(H), bars(A));
  const side = (seam, bar) => ({ seam, bar, plate: _isLight(seam) ? '#0B0B0D' : '#F7F4EE' });
  return { home: side(home, homeBar), away: side(away, awayBar) };
}
