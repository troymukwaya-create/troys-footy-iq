// ─── ANALYSIS ROUTE ─────────────────────────────────────────────────
// GET /api/analysis/:matchId     → everything the match page shows, from stored data
// GET /api/analysis/:matchId/ai  → Claude commentary, only when ANTHROPIC_API_KEY is set

import express from 'express';
import axios from 'axios';
import { CHAT_MODEL } from '../config/models.js';
import { safeQuery } from '../db/index.js';
import { getMatches, recordOf } from '../services/matchStore.js';
import { syncLiveMatch } from '../jobs/leagueSync.js';
import { computeConfidence, computeDataSufficiency } from '../services/probabilityEngine.js';
import { buildPostMatchReport } from '../services/postMatchReport.js';
import { explain } from '../engine/reasoning.js';
import { reviewOf } from '../engine/clubReview.js';
import { cacheFor, freshFor } from '../services/cdnCache.js';

const router = express.Router();

// Read at request time: dotenv runs after the imports.
const getAnthropicKey = () => process.env.ANTHROPIC_API_KEY || '';

/** Everything we know about one match, or null when we don't have it. */
async function buildAnalysis(matchId) {
  const [found] = await getMatches({ id: matchId });
  if (!found) return null;
  const { probability, ...match } = found;
  const { homeTeam, awayTeam } = match;

  // Only matches played before this one, so a finished match keeps its pre-match numbers.
  const before = (filter) => getMatches({ ...filter, to: match.date, status: ['FINISHED'], newestFirst: true });
  const [homeLast, awayLast, meetings] = await Promise.all([
    before({ teamId: homeTeam.id, limit: 10 }),
    before({ teamId: awayTeam.id, limit: 10 }),
    before({ teamId: homeTeam.id, opponentId: awayTeam.id, limit: 8 }),
  ]);
  const homeStats = recordOf(homeTeam.id, homeLast), awayStats = recordOf(awayTeam.id, awayLast);
  const h2h = headToHead(homeTeam.id, meetings);
  const analysis = { match, dataQuality: 'COMPLETE', dataIssues: [], probability, homeStats, awayStats, h2h, ai: null, generatedAt: new Date() };
  if (probability) probability.why = explain({ home: homeTeam.name, away: awayTeam.name, call: probability });

  if (match.status === 'FINISHED') return { ...analysis, ...await buildPostMatchReport(found) };
  analysis.lastTime = { home: lastTime(homeTeam.id, homeLast), away: lastTime(awayTeam.id, awayLast) };
  if (match.live) analysis.status = 'LIVE';
  if (!probability) return analysis;

  const evidence = { homeMatches: homeStats?.played ?? 0, awayMatches: awayStats?.played ?? 0 };
  probability.evidence = evidence;
  probability.confidence = computeConfidence(probability.probabilities, {
    dataQuality: 'FULL', dataSufficiency: computeDataSufficiency(evidence.homeMatches, evidence.awayMatches),
  });
  analysis.ai = summarise(match, probability, homeStats, awayStats, h2h);
  return analysis;
}

/** What became of the last prediction we made for a team. `matches`: its latest ones, newest first. */
function lastTime(teamId, matches) {
  for (const match of matches) {
    const review = reviewOf(match);
    if (!review) continue;
    const side = match.homeTeam.id === teamId ? 'home' : 'away';
    return {
      match: { id: match.id, date: match.date, home: match.homeTeam.name, away: match.awayTeam.name, score: match.score },
      chance: Math.round(match.probability.probabilities[side]),
      ...review, learned: review.learned.find(l => l.side === side)?.text ?? null,
    };
  }
  return null;
}

/** Earlier meetings, seen from the home side of the match at hand. */
function headToHead(homeId, meetings) {
  const { wins = 0, draws = 0, losses = 0, goalsFor = 0, goalsAgainst = 0 } = recordOf(homeId, meetings) || {};
  return {
    totalMatches: meetings.length, homeWins: wins, draws, awayWins: losses,
    avgGoals: meetings.length ? Math.round(10 * (goalsFor + goalsAgainst) / meetings.length) / 10 : 0,
    matches: meetings.map(m => ({
      date: m.date, home: m.homeTeam.name, away: m.awayTeam.name, homeGoals: m.score.home, awayGoals: m.score.away,
      winner: m.score.home > m.score.away ? m.homeTeam.name : m.score.home < m.score.away ? m.awayTeam.name : null,
    })),
  };
}

router.get('/:matchId', async (req, res) => {
  await syncLiveMatch(req.params.matchId);
  const analysis = await buildAnalysis(req.params.matchId);
  if (!analysis) return res.status(404).json({ error: true, message: 'Match not found' });
  cacheFor(res, freshFor([analysis.match])).json(analysis);
});

router.get('/:matchId/ai', async (req, res) => {
  const { matchId } = req.params;
  if (getAnthropicKey().length <= 20) return res.json({ ai: null, source: 'disabled' });

  const cached = await safeQuery(
    `SELECT analysis FROM ai_analysis_cache
     WHERE fixture_id = $1 AND created_at > NOW() - INTERVAL '6 hours'
     ORDER BY created_at DESC LIMIT 1`, [matchId]);
  if (cached?.rows[0]) return res.json({ ai: cached.rows[0].analysis, source: 'cache' });

  const base = await buildAnalysis(matchId);
  if (!base?.probability || base.match.status === 'FINISHED') return res.json({ ai: null, source: 'settled' });
  try {
    const ai = await getAIInsights(base.match, base.homeStats, base.awayStats, base.h2h, base.probability);
    // It may be less sure than the model (an injury, say), never more.
    if (typeof ai.confidence === 'number') ai.confidence = Math.min(ai.confidence, Math.round(base.probability.confidence.score));
    await safeQuery('INSERT INTO ai_analysis_cache (fixture_id, analysis) VALUES ($1, $2)', [matchId, JSON.stringify(ai)]);
    res.json({ ai, source: 'fresh' });
  } catch (err) {
    console.error(`[analysis/ai] ${matchId}:`, err.message);
    res.json({ ai: null, source: 'claude-error' });
  }
});

// ─── AI ANALYSIS via Claude ─────────────────────────────────────────
async function getAIInsights(match, homeStats, awayStats, h2h, prob) {
  // Defensive: the /ai route must never 500. Without a match or model output
  // there is nothing to send Claude — return null and let the route answer 200.
  if (!match || !prob?.probabilities) return null;
  const home = match.homeTeam?.name || 'Home';
  const away = match.awayTeam?.name || 'Away';

  const prompt = `Act as a professional football analyst. Analyze this match using the data provided.

MATCH: ${home} vs ${away}
LEAGUE: ${match.league?.name || 'Unknown'}
DATE: ${match.date || 'TBD'}

POISSON MODEL OUTPUT:
- Win probabilities: ${home} ${prob.probabilities.home}% | Draw ${prob.probabilities.draw}% | ${away} ${prob.probabilities.away}%
- Expected goals: ${home} ${prob.expectedGoals.home} | ${away} ${prob.expectedGoals.away} | Total ${prob.expectedGoals.total}
- Our scoreline: ${prob.topScorelines?.[0]?.score || 'N/A'} (${prob.topScorelines?.[0]?.probability || 0}%)
- Over 2.5 Goals: ${prob.overUnder.over25}% | Under 2.5: ${prob.overUnder.under25}%
- BTTS Yes: ${prob.btts.yes}% | BTTS No: ${prob.btts.no}%
- Risk Level: ${prob.riskLevel}

TEAM STATS:
${home}: Form ${homeStats?.form || 'N/A'} | Avg scored ${homeStats?.avgGoalsFor || 'N/A'} | Avg conceded ${homeStats?.avgGoalsAgainst || 'N/A'} | P${homeStats?.played || 0} W${homeStats?.wins || 0} D${homeStats?.draws || 0} L${homeStats?.losses || 0}
${away}: Form ${awayStats?.form || 'N/A'} | Avg scored ${awayStats?.avgGoalsFor || 'N/A'} | Avg conceded ${awayStats?.avgGoalsAgainst || 'N/A'} | P${awayStats?.played || 0} W${awayStats?.wins || 0} D${awayStats?.draws || 0} L${awayStats?.losses || 0}

H2H (last ${h2h.totalMatches} meetings):
${home} wins: ${h2h.homeWins} | Draws: ${h2h.draws} | ${away} wins: ${h2h.awayWins} | Avg goals: ${h2h.avgGoals}

Explain concisely and be data-driven. Be honest about uncertainty: when the
win/draw/win spread is close, confidence MUST be low. Do NOT inflate confidence
with near-certain markets like "Over 0.5 Goals". Return ONLY this JSON (no markdown fences):
{
  "verdict": "2-3 sentence overall match verdict",
  "keyInsights": ["insight 1", "insight 2", "insight 3", "insight 4"],
  "tacticalExpectation": "1-2 sentences on how the match will likely play out",
  "riskReasoning": "1 sentence explaining why this risk level is appropriate",
  "recommendedPick": "Best value market name (avoid trivial near-certain markets)",
  "confidence": "INTEGER 0-100 = your honest certainty in the PREDICTED RESULT from the 1X2 spread; an even match must be under 40",
  "matchPattern": "e.g. 'Low-scoring tactical battle' or 'High-tempo attacking match'"
}`;

  const response = await axios.post('https://api.anthropic.com/v1/messages', {
    model: CHAT_MODEL,
    max_tokens: 800,
    messages: [{ role: 'user', content: prompt }],
  }, {
    headers: {
      'x-api-key': getAnthropicKey(),
      'anthropic-version': '2023-06-01',
      'Content-Type': 'application/json',
    },
    timeout: 25000,
  });

  const text = (response.data?.content?.[0]?.text || '{}').replace(/```json|```/g, '').trim();
  return JSON.parse(text);
}

// ─── The same panel without Claude: the numbers in plain words ──────
function summarise({ homeTeam, awayTeam }, prob, homeStats, awayStats, h2h) {
  const { home, draw, away } = prob.probabilities;
  const { over25, under25 } = prob.overUnder;
  const goals = prob.expectedGoals.total;
  const average = (team, s) => `${team.name} score ${s.avgGoalsFor} and concede ${s.avgGoalsAgainst} a game over their last ${s.played}`;
  return {
    verdict: `${homeTeam.name} ${home}%, draw ${draw}%, ${awayTeam.name} ${away}%. ` + (
      over25 >= 55 ? `More than two goals is the likelier outcome, at ${over25}%.`
      : under25 >= 55 ? `Two goals or fewer is the likelier outcome, at ${under25}%.`
      : `More than two goals has a ${over25}% chance.`),
    keyInsights: [
      homeStats && average(homeTeam, homeStats),
      awayStats && average(awayTeam, awayStats),
      h2h.totalMatches > 0 && `Last ${h2h.totalMatches} meetings: ${homeTeam.name} won ${h2h.homeWins}, ${awayTeam.name} won ${h2h.awayWins}, ${h2h.draws} drawn`,
      `Our score: ${prob.topScorelines[0].score} (${prob.topScorelines[0].probability}%)`,
    ].filter(Boolean),
    riskReasoning: `The most likely result has a ${Math.max(home, draw, away)}% chance, so we call this ${prob.riskLevel.toLowerCase()} risk.`,
    confidence: Math.round(prob.confidence.score),
    matchPattern: `${goals} goals expected`,
  };
}

export default router;
