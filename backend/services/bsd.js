// ─── LIVE FEED: Bzzoiro Sports Data (sports.bzzoiro.com) ────────────
// Scores by the minute, match statistics and events, for all nine leagues.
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
const get = async (path, params) =>
  (await client.get(path, { params, headers: { Authorization: `Token ${process.env.BSD_API_KEY}` } })).data;

const LEAGUES = { PL: 1, PPL: 2, PD: 3, SA: 4, BL1: 5, FL1: 6, CL: 7, DED: 10, ELC: 12 };
const HALVES = { '1st_half': 0, '2nd_half': 45 }; // minutes played before it
const EVENTS = ['goal', 'penalty_goal', 'own_goal', 'penalty_missed', 'red_card', 'second_yellow_card'];

/** A league's latest results with their team ids, in the shape pairTeams() reads. */
export async function fetchFinished(code, since) {
  const { results } = await get('events/', {
    league_id: LEAGUES[code], status: 'finished', date_from: since.toISOString().slice(0, 10), limit: 200,
  });
  return results.map(e => ({
    day: dayOf(e.event_date), home: String(e.home_team_id), away: String(e.away_team_id), score: [e.home_score, e.away_score],
  }));
}

/** What to show for the clock, and the minute our 90-minute chances work with (null: they don't apply any more). */
function clockOf({ status, period, period_started_at: started }) {
  if (status === 'finished' || period === 'FT') return { label: 'Full time', minute: null };
  if (status === 'penalties') return { label: 'Penalties', minute: null };
  if (period === 'halftime') return { label: 'Half time', minute: 45 };
  if (!(period in HALVES)) return { label: 'Extra time', minute: null };
  if (!started) return {}; // worked out from the kickoff instead
  // Their own minute can run from the start of the match or of the half: count it ourselves.
  const end = HALVES[period] + 45;
  const gone = HALVES[period] + Math.max(1, Math.ceil((Date.now() - new Date(started)) / 60000));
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
  return {
    possession: both(s => s.ball_possession), attempts: both(s => s.total_shots), shots: both(s => s.shots_on_target),
    corners: both(s => s.corner_kicks), xg: both(s => s.xg?.actual), reds: both(s => s.red_cards ?? 0),
    events: commentary.filter(l => EVENTS.includes(l.type)).map(l => ({
      type: l.type, side: l.team, player: l.player?.name ?? null, minute: `${l.minute}${l.added_time ? `+${l.added_time}` : ''}'`,
      score: l.score && [l.score.home, l.score.away],
    })),
  };
}
