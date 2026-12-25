// ─── FIXTURE ROUTES ─────────────────────────────────────────────────
// Matches and teams, read from our own database. jobs/leagueSync.js fills it.

import express from 'express';
import { getMatches, getTeams } from '../services/matchStore.js';
import { syncLeagues } from '../jobs/leagueSync.js';
import { cacheFor, freshFor } from '../services/cdnCache.js';

const router = express.Router();

const HOUR = 3600000, DAY = 24 * HOUR;
const FINISHED = ['FINISHED'], OPEN = ['SCHEDULED', 'IN_PLAY', 'PAUSED'];
const from = (ms) => new Date(Date.now() + ms);

/** A match as the lists need it: the prediction cut down to what a card shows. */
export function toCard({ stats, ...match }) {
  const p = match.probability;
  return {
    ...match,
    probability: p && {
      riskLevel: p.riskLevel, probabilities: p.probabilities, topScorelines: p.topScorelines.slice(0, 2), tooClose: p.tooClose,
      overUnder: { over25: p.overUnder.over25 }, btts: p.btts, model: p.model, locked: p.locked,
      odds: p.odds, modelProbs: p.modelProbs, marketProbs: p.marketProbs, valueEdges: p.valueEdges,
    },
  };
}

function sendList(res, matches) {
  cacheFor(res, freshFor(matches)).json({ fixtures: matches.map(toCard), source: 'football-data.org', mode: 'live', total: matches.length });
}

// GET /api/fixtures/all: the last three days and the next two weeks, or
// the next 30 matches when a break leaves the two weeks nearly empty.
router.get('/all', async (_req, res) => {
  const matches = await getMatches({ from: from(-3 * DAY), to: from(14 * DAY) });
  const known = new Set(matches.map(m => m.id));
  if (matches.filter(m => m.status !== 'FINISHED').length < 30) {
    matches.push(...(await getMatches({ from: from(0), status: OPEN, limit: 30 })).filter(m => !known.has(m.id)));
  }
  sendList(res, matches);
});

// GET /api/fixtures/upcoming
router.get('/upcoming', async (_req, res) => {
  sendList(res, await getMatches({ from: from(0), status: OPEN, limit: 30 }));
});

// GET /api/fixtures/finished
router.get('/finished', async (_req, res) => {
  sendList(res, await getMatches({ status: FINISHED, newestFirst: true, limit: 30 }));
});

// GET /api/fixtures/live: matches in play. Asks the match API for new scores
// first, at most once a minute however many people are watching.
router.get('/live', async (_req, res) => {
  await syncLeagues({ full: false }).catch(err => console.error('[SYNC]', err.message)); // the stored scores still help
  const around = await getMatches({ from: from(-4 * HOUR), to: from(HOUR / 2), status: OPEN });
  cacheFor(res, freshFor(around)).json(around.filter(m => m.status !== 'SCHEDULED').map(toCard));
});

// GET /api/fixtures/search?q=arsenal: teams by name, accents ignored
const plain = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/ø/gi, 'o').toLowerCase();
router.get('/search', async (req, res) => {
  const q = plain(req.query.q).trim();
  const teams = q.length < 2 ? [] : (await getTeams()).filter(t => plain(`${t.name}|${t.fullName}|${t.tla}`).includes(q));
  const rank = (t) => (plain(t.name).startsWith(q) ? 0 : 1);
  cacheFor(res, HOUR / 1000).json({
    results: teams.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)).slice(0, 12)
      .map(t => ({ id: t.id, name: t.name, logo: t.crest, country: t.league, national: false })),
  });
});

// GET /api/fixtures/team/:id
router.get('/team/:id', async (req, res) => {
  const team = (await getTeams()).find(t => t.id === req.params.id);
  if (!team) return res.status(404).json({ error: true, message: 'Team not found' });
  cacheFor(res, HOUR / 1000).json({ id: team.id, name: team.name, fullName: team.fullName, logo: team.crest, country: team.league });
});

// GET /api/fixtures/team-fixtures/:id: last ten and next ten matches
router.get('/team-fixtures/:id', async (req, res) => {
  const teamId = req.params.id;
  const matches = (await Promise.all([
    getMatches({ teamId, status: OPEN, limit: 10 }),
    getMatches({ teamId, status: FINISHED, newestFirst: true, limit: 10 }),
  ])).flat();
  cacheFor(res, freshFor(matches)).json(matches.map(toCard));
});

// GET /api/fixtures/:id: one match, for links to a match outside the lists above
router.get('/:id', async (req, res) => {
  const [match] = await getMatches({ id: req.params.id });
  if (!match) return res.status(404).json({ error: true, message: 'Match not found' });
  cacheFor(res, freshFor([match])).json(toCard(match));
});

export default router;
