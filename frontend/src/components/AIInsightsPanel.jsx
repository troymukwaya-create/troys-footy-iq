import React, { useMemo } from 'react';
import { RailHead, GapRow } from './fixture/edgeCards.jsx';
import { disp } from './fixture/primitives.jsx';
import { fixtureView } from './fixture/oddData.js';
import { usePerformance, useLeague } from '../hooks/useQueries.js';
import LeagueMark from './LeagueMark.jsx';
import { Table } from './LeagueView.jsx';

// Upcoming matches where our own number, before the odds, is furthest from the bookmakers' average. One side per match.
function marketGaps(fixtures) {
  return fixtures
    .filter((f) => f.probability?.valueEdges)
    .map((f) => {
      const v = fixtureView(f);
      const { modelProbs, marketProbs, valueEdges: e } = f.probability;
      const side = Math.abs(e.home) >= Math.abs(e.away) ? 'home' : 'away';
      const [team, other] = side === 'home' ? [f.homeTeam, f.awayTeam] : [f.awayTeam, f.homeTeam];
      return { f, state: v.state, team, opponent: other.name, when: v.when, color: v.pal[side].bar, ours: modelProbs[side], market: marketProbs[side], gap: e[side] };
    })
    .filter((c) => c.state === 'upcoming' && Math.abs(c.gap) >= 0.5)
    .sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap))
    .slice(0, 5);
}

/** Right column: the table around the open match, or where we differ from the bookmakers. */
export function AIInsightsPanel({ fixture, fixtures = [], onSelect, onSelectTeam }) {
  if (fixture) return <Standing fixture={fixture} onSelectTeam={onSelectTeam} />;
  return <Gaps fixtures={fixtures} onSelect={onSelect} />;
}

function Gaps({ fixtures, onSelect }) {
  const gaps = useMemo(() => marketGaps(fixtures), [fixtures]);
  const { data } = usePerformance();
  const test = data?.backtest?.higherThanMarket;
  return (
    <section style={{ padding: 16 }}>
      <RailHead title="Against the bookmakers">
        Our own number, before we look at the odds, next to the bookmakers' average. A gap means we disagree with them.
        {test && ` Don't bet on it: backing every result we rated higher than they did lost ${Math.abs(test.returnPct).toFixed(1)}% of the money staked across ${data.backtest.matches.toLocaleString('en-GB')} past matches.`}
      </RailHead>
      {gaps.length > 0
        ? <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>{gaps.map((c) => <GapRow key={c.f.id} c={c} onClick={() => onSelect?.(c.f)} />)}</div>
        : <p style={{ fontSize: 12.5, color: 'var(--text-tertiary)', lineHeight: 1.55 }}>Nothing to compare yet. Bookmakers' odds usually reach us a few days before kickoff.</p>}
    </section>
  );
}

function Standing({ fixture, onSelectTeam }) {
  const code = fixture.league?.code;
  const { data } = useLeague(code);
  if (!data?.table?.length) return null;
  return (
    <section style={{ padding: 16 }}>
      <h3 style={{ ...disp(15, 800), display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}><LeagueMark code={code} size={28} />{fixture.league.name}</h3>
      <Table rows={data.table} compact marked={[fixture.homeTeam?.id, fixture.awayTeam?.id]} onSelectTeam={onSelectTeam} />
    </section>
  );
}
