// ─── LEAGUE ROUTES ──────────────────────────────────────────────────

import express from 'express';
import { FD_LEAGUES } from '../constants/leagues.js';
import { getMatches, getTable } from '../services/matchStore.js';
import { cacheFor, freshFor } from '../services/cdnCache.js';
import { toCard } from './fixtures.js';

const router = express.Router();

// GET /api/leagues
router.get('/', (_req, res) => {
  res.json(Object.entries(FD_LEAGUES).map(([code, { name, country }]) => ({ code, name, country })));
});

// GET /api/leagues/:code: the table, the next matches and the latest results.
// Not tied to a date window, so a league on its winter break still has a full page.
router.get('/:code', async (req, res) => {
  const { code } = req.params;
  if (!Object.hasOwn(FD_LEAGUES, code)) return res.status(404).json({ error: true, message: 'League not found' });
  const [table, next, latest] = await Promise.all([
    getTable(code),
    getMatches({ code, status: ['SCHEDULED', 'IN_PLAY', 'PAUSED'], limit: 20 }),
    getMatches({ code, status: ['FINISHED'], newestFirst: true, limit: 20 }),
  ]);
  const { name, country } = FD_LEAGUES[code];
  cacheFor(res, freshFor(next)).json({ league: { code, name, country }, table, next: next.map(toCard), latest: latest.map(toCard) });
});

export default router;
