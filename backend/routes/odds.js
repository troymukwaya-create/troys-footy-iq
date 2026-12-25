// ─── ODDS ROUTE ─────────────────────────────────────────────────────
// GET /api/odds/:fixtureId/markets → the bookmakers' average odds beside our numbers.
//
// No outcome is called "value": in the backtest, backing the ones we rate higher
// than the bookmakers lost about 8% of the stake, the same as backing everything.

import { Router } from 'express';
import { getMatches } from '../services/matchStore.js';
import { devig } from '../engine/clubModel.js';
import { cacheFor, freshFor } from '../services/cdnCache.js';

const router = Router();
const round = (x) => Math.round(x * 1e4) / 1e4;

router.get('/:fixtureId/markets', async (req, res) => {
  const [match] = await getMatches({ id: req.params.fixtureId });
  if (!match) return res.status(404).json({ error: true, message: 'Match not found' });
  const p = match.probability;

  const market = (type, label, names, odds, ours) => {
    const fair = devig(odds); // the bookmakers' chances without their margin
    return fair && {
      type, label,
      outcomes: names.map((name, i) => ({
        name, odds: odds[i],
        model_probability: round(ours[i] / 100),
        market_probability: round(fair[i]),
        difference: round(ours[i] / 100 - fair[i]),
      })),
    };
  };
  const data = p?.odds ? [
    market('1X2', 'Match winner', [match.homeTeam.name, 'Draw', match.awayTeam.name], p.odds.odds,
      [p.probabilities.home, p.probabilities.draw, p.probabilities.away]),
    market('OU25', 'Goals', ['Over 2.5', 'Under 2.5'], p.odds.ou, [p.overUnder.over25, p.overUnder.under25]),
  ].filter(Boolean) : [];
  cacheFor(res, freshFor([match])).json({ error: false, data });
});

export default router;
