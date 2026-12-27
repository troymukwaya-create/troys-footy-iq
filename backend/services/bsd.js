// ─── LIVE FEED: Bzzoiro Sports Data (sports.bzzoiro.com) ────────────
// Scores by the minute, match statistics and events for all nine leagues, the
// bookmakers' odds until kickoff, and who is missing.
// Free: 7,500 calls a day with a key in BSD_API_KEY. Without a key nothing here
// is ever called, and the site shows what football-data.org knows.
//
// API license 4.0 (1 October 2026): the data may be stored, shown on our own
// site and used for our models. It may not be passed on as a data feed, shown
// as official, or fetched with a second account.

import axios from 'axios';
import { dayOf } from './footballDataCsv.js';

export const hasLiveFeed = () => !!process.env.BSD_API_KEY;

const client = axios.create({ baseURL: 'https://sports.bzzoiro.com/api/v2/', timeout: 8000 });

/** Today's calls as their last answer counted them: { left, of, resetAt }. Empty until something was asked. */
export const quota = {};
const count = (headers = {}) => {
  const [, left, seconds] = /\br=(\d+);t=(\d+)/.exec(headers.ratelimit) || [];
  const [, of] = /\bq=(\d+)/.exec(headers['ratelimit-policy']) || [];
  if (left) Object.assign(quota, { left: Number(left), of: Number(of) || null, resetAt: Date.now() + seconds * 1000 });
};
client.interceptors.response.use((res) => { count(res.headers); return res; }, (err) => { count(err.response?.headers); throw err; });

const get = async (path, params) =>
  (await client.get(path, { params, headers: { Authorization: `Token ${process.env.BSD_API_KEY}` } })).data;

const LEAGUES = { PL: 1, PPL: 2, PD: 3, SA: 4, BL1: 5, FL1: 6, CL: 7, DED: 10, ELC: 12 };
const HALVES = { '1st_half': [0, 'First half'], '2nd_half': [45, 'Second half'] }; // minutes played before it
const SENT_OFF = ['red_card', 'second_yellow_card'];
const EVENTS = ['goal', 'penalty_goal', 'own_goal', 'penalty_missed', ...SENT_OFF];

/** A league's latest results with their team ids, in the shape pairTeams() reads. */
export async function fetchFinished(code, since) {
  const { results } = await get('events/', {
    league_id: LEAGUES[code], status: 'finished', date_from: since.toISOString().slice(0, 10), limit: 200,
  });
  return results.map(e => ({
    day: dayOf(e.event_date), home: String(e.home_team_id), away: String(e.away_team_id), score: [e.home_score, e.away_score],
  }));
}

/** A league's matches of the coming week. */
export async function fetchComing(code) {
  const date = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
  const { results } = await get('events/', { league_id: LEAGUES[code], status: 'notstarted', date_from: date(0), date_to: date(8), limit: 200 });
  return results.map(e => ({ id: e.id, home: String(e.home_team_id), away: String(e.away_team_id) }));
}

// Bookmakers keep a few percent for themselves. Prices that say otherwise are a mistake.
const believable = (prices) => {
  const total = prices.reduce((sum, price) => sum + (price > 1 ? 1 / price : NaN), 0);
  return total > 1 && total < 1.25 ? prices : null;
};

/** The bookmakers' average odds for a match, when there are any, and when to ask again (`next`). */
export async function fetchOdds(id) {
  const { odds: o, next_update_at: next } = await get(`events/${id}/odds/`);
  const odds = believable([o.home_win, o.draw, o.away_win]);
  return {
    ...(odds && { odds, ou: believable([o.over_25_goals, o.under_25_goals]) }),
    next: next ? Date.parse(next) : Date.now() + 4 * 3600000,
  };
}

// Only suspensions and ordinary injuries are passed on. Other reasons are private, or could do harm if they are wrong.
const INJURY = /injury|hamstring|knock|strain|sprained|broken|fracture|rupture|ligament|surgery|concussion|dislocated|bruised|cramps|pulled|dead leg/i;
const whyOut = ({ status, reason }) => {
  if (status === 'suspended' || /suspension/i.test(reason)) return 'suspended';
  return INJURY.test(reason) ? reason.replace('Knock Injury', 'knock').replace(/\b(?!Achilles)[A-Z][a-z]+/g, w => w.toLowerCase()) : null;
};

/** Who is missing or doubtful, by side. Final once the line-ups are out: whoever made the squad after all is left out. null: nobody knows yet. */
export async function fetchMissing(id) {
  const { unavailable_players: out, lineups, lineup_status: status } = await get(`events/${id}/lineups/`);
  const final = status === 'confirmed';
  const side = (name) => {
    const { players = [], substitutes = [] } = (final && lineups?.[name]) || {};
    const squad = [...players, ...substitutes].map(p => p.id);
    return out[name].filter(p => !squad.includes(p.id)).map(p => ({ name: p.name, why: whyOut(p) }));
  };
  return out && { home: side('home'), away: side('away'), final };
}

/**
 * What to show for the clock, and the minute our 90-minute chances work with. null: they don't apply any more.
 * 0: not said, so it is worked out from the kickoff. Both are always set, or the last answer's would stay.
 */
function clockOf({ status, period, period_started_at: started }) {
  if (status === 'finished' || period === 'FT') return { label: 'Full time', minute: null };
  if (status === 'penalties') return { label: 'Penalties', minute: null };
  if (period === 'halftime') return { label: 'Half time', minute: 45 };
  if (period === 'extra_time') return { label: 'Extra time', minute: null };
  if (!started || !(period in HALVES)) return { label: '', minute: 0 };
  // Their own minute can run from the start of the match or of the half: count it ourselves.
  const [before, name] = HALVES[period], end = before + 45;
  const gone = before + Math.max(1, Math.ceil((Date.now() - new Date(started)) / 60000));
  // Right after the break they still give the first half's start, which would make it the 116th minute.
  if (gone > end + 15) return { label: name, minute: 0 };
  return { label: gone > end ? `${end}+${gone - end}'` : `${gone}'`, minute: Math.min(gone, end) };
}

/** Every match being played right now. */
export async function fetchLive() {
  const { events } = await get('events/live/', { limit: 200 });
  return events.filter(e => !['notstarted', 'delayed'].includes(e.status)).map(e => ({
    home: String(e.home_team_id), away: String(e.away_team_id),
    live: {
      id: e.id, at: Date.now(), paused: e.period === 'halftime', ...clockOf(e),
      score: [(e.home_score ?? 0) + (e.extra_time_score?.home ?? 0), (e.away_score ?? 0) + (e.extra_time_score?.away ?? 0)],
    },
  }));
}

/** A match's statistics, [home, away] each and only those published for both, and its goals, reds and missed penalties. */
export async function fetchDetails(id) {
  const [{ stats }, { commentary }] = await Promise.all([get(`events/${id}/stats/`), get(`events/${id}/commentary/`)]);
  const both = (read) => {
    const pair = [stats?.home, stats?.away].map(s => s && read(s));
    return pair.every(Number.isFinite) ? pair : undefined;
  };
  // A coach who is sent off has no id, and leaves nobody a man short.
  const events = commentary.filter(l => EVENTS.includes(l.type) && (l.player?.id || !SENT_OFF.includes(l.type)));
  // During a match the statistics can miss a red card that is already among the events.
  const reds = ['home', 'away'].map(side => Math.max(stats?.[side]?.red_cards ?? 0, events.filter(l => l.team === side && SENT_OFF.includes(l.type)).length));
  return {
    possession: both(s => s.ball_possession), attempts: both(s => s.total_shots), shots: both(s => s.shots_on_target),
    corners: both(s => s.corner_kicks), xg: both(s => s.xg?.actual), reds,
    events: events.map(l => ({
      type: l.type, side: l.team, player: l.player?.name ?? null, minute: `${l.minute}${l.added_time ? `+${l.added_time}` : ''}'`,
      score: l.score && [l.score.home, l.score.away],
    })),
  };
}
