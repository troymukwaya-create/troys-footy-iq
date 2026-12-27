// ─── WORDS AND NUMBERS OF THE ADMIN PAGES ───────────────────────────
// The server sends codes (backend/routes/admin.js); everything the owner reads is here.

import { leagueOf } from '../constants/leagues.js';

export const count = (n) => Number(n || 0).toLocaleString('en-GB');
export const plural = (n, one, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;
export const share = (part, whole) => (whole ? `${Math.round((100 * part) / whole)}%` : '');
export const clock = (time) => new Date(time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
export const dayOf = (time) => new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

const passed = new Intl.RelativeTimeFormat('en');
export function ago(time, now = Date.now()) {
  const s = (now - new Date(time)) / 1000;
  if (s < 60) return 'just now';
  const [unit, size] = s < 3600 ? ['minute', 60] : s < 86400 ? ['hour', 3600] : ['day', 86400];
  return passed.format(-Math.floor(s / size), unit);
}

/** This period against the one before. Under 20 a percentage says nothing, so small numbers are compared as they are. */
export function change(now, before, than) {
  const percent = Math.round((100 * (now - before)) / before);
  if (before < 20 ? now === before : !percent) return { up: null, text: `same as ${than}` };
  const much = before < 20 ? count(Math.abs(now - before)) : `${Math.abs(percent)}%`;
  return { up: now > before, text: `${much} ${now > before ? 'more' : 'fewer'} than ${than}` };
}

/** Round marks for the side of a chart, from 0 to at least `max`, five at most. */
export function ticks(max) {
  const size = 10 ** Math.floor(Math.log10(max));
  const step = [size / 2, size, 2 * size, 5 * size].find((s) => s >= 1 && max / s <= 4);
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

// ─── Visitors ───────────────────────────────────────────────────────

const PAGES = {
  '/': 'Home page', '/match': 'Match pages', '/league': 'League pages', '/team': 'Club pages', '/how-it-works': 'How it works', '/privacy': 'Privacy page',
  '/?tab=ai': 'Odds tab on a phone', '/?tab=leagues': 'League list on a phone', '/auth': 'Sign-in',
  '/?league=TODAY': "Today's matches", '/?league=TOMORROW': "Tomorrow's matches", '/?league=LIVE': 'Live matches',
};
export const pageName = (path) => PAGES[path] || path;

export const EVENTS = { parlay_add_pick: 'Added a pick to the slip', share_clicked: 'Shared a slip', slip_link_opened: 'Opened a shared slip' };
export function stepText({ event, path, name }) {
  if (event !== '$pageview' && event !== 'prediction_viewed') return EVENTS[event] || event;
  return name || (path.startsWith('/?match=') ? 'A match that is no longer stored' : pageName(path));
}

const regions = new Intl.DisplayNames(['en'], { type: 'region' });
const isCountry = (code) => /^[A-Z]{2}$/.test(code || ''); // Tor visitors come as "T1", and DisplayNames throws on such codes
export const countryName = (code) => (isCountry(code) ? regions.of(code) : code || 'Unknown country');
export const flagOf = (code) => (isCountry(code) ? String.fromCodePoint(...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0))) : '🌍');
export const deviceName = (device) => ({ mobile: 'Phone', tablet: 'Tablet', desktop: 'Computer' }[device] || 'Unknown device');
export const sourceName = (source) => source || 'Direct or unknown';

const list = new Intl.ListFormat('en-GB');
/** What we have about a person, or deleted. */
export const storedText = ({ records, slips, addresses }) => list.format([
  records > 0 && plural(records, 'visit record'), slips > 0 && plural(slips, 'shared slip'), addresses > 0 && plural(addresses, 'email address', 'email addresses'),
].filter(Boolean)) || 'nothing';

// ─── The machinery ──────────────────────────────────────────────────

const PARTS = {
  matches: 'Scores and fixtures', 'engine:odds': 'Odds file', live: 'Live scores and statistics', 'live:teams': 'Club names of the live service',
  'live:coming': 'Odds and missing players (live service)', 'live:final': 'Final statistics (live service)',
};
const OF_LEAGUE = { season: 'season list', table: 'table', past: 'last season', engine: 'ratings' };
export function partName(name) {
  const [kind, code] = name.split(':');
  return PARTS[name] || `${leagueOf(code)?.name || code} ${OF_LEAGUE[kind] || kind}`;
}

export function problemText(p) {
  const half = (hour, minute) => clock(new Date().setUTCHours(hour, minute, 0, 0)); // the schedule in vercel.json is in UTC
  switch (p.kind) {
    case 'late': return {
      title: 'The automatic update is late',
      text: `${p.at ? `The last one ran ${ago(p.at)}.` : 'None has been recorded yet.'} It should run every half hour from ${half(8, 0)} to ${half(23, 30)}. Press "Update now" on the System page. If it is still late tomorrow, the schedule in Vercel has stopped.`,
    };
    case 'failed': return { title: "Some data didn't load", text: `${p.parts.map(partName).join(', ')}. The site keeps showing the last version it got and tries again at every update.` };
    case 'unpredicted': return { title: `${plural(p.n, 'match', 'matches')} in the next two days without a prediction`, text: 'Every league match should have one by now. Press "Update now" on the System page.' };
    case 'unfinished': return { title: `${plural(p.n, 'match', 'matches')} without a final score`, text: 'Kickoff was more than four hours ago. The match was probably stopped, or the match data service is behind.' };
    case 'ungraded': return { title: `${plural(p.n, 'finished match', 'finished matches')} not graded`, text: 'We had a prediction and the match ended hours ago. Press "Update now" on the System page.' };
    case 'live-key': return { title: 'Live statistics are off', text: 'The key of the live service (BSD_API_KEY) is missing in Vercel. Without it, the minute is an estimate and there are no shots, cards or missing players.' };
    case 'live-calls': return { title: 'The live service is nearly used up for today', text: `${p.left ? `${count(p.left)} calls are left` : 'No calls are left'} until ${clock(p.resetAt)}. Without them the minute is an estimate.` };
    case 'storage': return { title: 'The database is more than 80% full', text: "The free plan stops at 1 GB, and a full database can't save new predictions." };
    case 'paid': return { title: 'A paid service is connected', text: `Vercel holds a key for ${p.names.join(' and ')}, so the site can cost money. Remove the key there if you don't want that.` };
    default: return { title: 'Something needs a look', text: `The server reports "${p.kind}".` };
  }
}
