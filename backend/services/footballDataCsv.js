// ─── FOOTBALL-DATA.CO.UK ────────────────────────────────────────────
// Free CSVs (no key): results with match stats and bookmakers' average odds,
// plus one small file with odds for the next few days. Feeds engine/clubModel.js.

import axios from 'axios';

const BASE = 'https://www.football-data.co.uk';

// Our competition code → their division code.
export const DIVISIONS = { PL: 'E0', ELC: 'E1', BL1: 'D1', SA: 'I1', PD: 'SP1', FL1: 'F1', DED: 'N1', PPL: 'P1' };

export const dayOf = (date) => Math.floor(new Date(date).getTime() / 86400000);

/** Season codes up to the current one, oldest first: seasonCodes(2) → ['2526', '2627']. */
export function seasonCodes(count, now = new Date()) {
  const start = now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  return Array.from({ length: count }, (_, i) => start - count + 1 + i)
    .map(y => String(y % 100).padStart(2, '0') + String((y + 1) % 100).padStart(2, '0'));
}

// What happened in a match: our name → their home and away columns. `shots` are on target, `attempts` all of them.
const STATS = {
  half: ['HTHG', 'HTAG'], attempts: ['HS', 'AS'], shots: ['HST', 'AST'],
  corners: ['HC', 'AC'], reds: ['HR', 'AR'], xg: ['HxG', 'AxG'], // xG since 2026/27
};

/** The files are plain: no quoted fields, a BOM on some, dates as dd/mm/yyyy or dd/mm/yy. */
export function parseCsv(text) {
  const [head, ...lines] = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean).map(l => l.split(','));
  const col = Object.fromEntries((head || []).map((name, i) => [name, i]));
  if (!('HomeTeam' in col) || !('Date' in col)) throw new Error('unexpected CSV format');

  return lines.filter(l => l[col.HomeTeam] && l[col.Date]).map(l => {
    const num = (name) => { const v = parseFloat(l[col[name]]); return Number.isFinite(v) ? v : null; };
    const set = (...names) => { const v = names.map(num); return v.includes(null) ? null : v; };
    const [d, m, y] = l[col.Date].split('/').map(Number);
    // The second names are from seasons before 2019/20.
    const odds = set('AvgH', 'AvgD', 'AvgA') || set('BbAvH', 'BbAvD', 'BbAvA');
    const ou = set('Avg>2.5', 'Avg<2.5') || set('BbAv>2.5', 'BbAv<2.5');
    return {
      div: l[col.Div],
      day: Date.UTC(y < 100 ? 2000 + y : y, m - 1, d) / 86400000,
      home: l[col.HomeTeam],
      away: l[col.AwayTeam],
      score: set('FTHG', 'FTAG'),
      pre: { odds, ou },
      close: { odds: set('AvgCH', 'AvgCD', 'AvgCA') || set('PSCH', 'PSCD', 'PSCA') || odds, ou: set('AvgC>2.5', 'AvgC<2.5') || ou },
      stats: Object.fromEntries(Object.entries(STATS).map(([k, names]) => [k, set(...names)]).filter(([, v]) => v)),
    };
  });
}

async function getCsv(path) {
  const r = await axios.get(`${BASE}/${path}`, { timeout: 15000, responseType: 'text' });
  return parseCsv(r.data);
}

/** Played matches of one division for the given seasons. A season not started yet is a 404: skipped. */
export async function fetchResults(div, seasons) {
  const files = await Promise.all(seasons.map(s =>
    getCsv(`mmz4281/${s}/${div}.csv`).catch(e => { if (e.response?.status === 404) return []; throw e; })));
  return files.flat().filter(m => m.score);
}

/** Matches of the next few days that already have odds. */
export async function fetchUpcomingOdds() {
  return (await getCsv('fixtures.csv')).filter(m => m.pre.odds);
}

/**
 * Pair their team names with our team ids ("Sp Lisbon" is fd_t_498).
 * Spelling is unreliable, results are not: the same score on the same day is a
 * vote for both teams, and after a few rounds the right pairs win by a mile.
 * @param {Array} csv - from fetchResults
 * @param {Array<{day, home, away, score}>} ours - finished matches with our team ids
 * @param {Object} known - pairs from earlier runs, kept
 * @returns {Object<string,string>} our id → their name
 */
export function pairTeams(csv, ours, known = {}) {
  const pairs = { ...known };
  const taken = new Set(Object.values(pairs));
  const byResult = Map.groupBy(ours, m => `${m.day}|${m.score}`);
  const votes = new Map();
  for (const m of csv) {
    for (const o of byResult.get(`${m.day}|${m.score}`) || []) {
      for (const side of ['home', 'away']) {
        const key = `${o[side]}|${m[side]}`;
        votes.set(key, (votes.get(key) || 0) + 1);
      }
    }
  }
  for (const [key, n] of [...votes].sort((a, b) => b[1] - a[1])) {
    if (n < 3) break;
    const [id, name] = key.split('|');
    if (pairs[id] || taken.has(name)) continue;
    pairs[id] = name;
    taken.add(name);
  }
  return pairs;
}
