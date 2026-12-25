import React, { useMemo } from 'react';
import { useStore } from '../store/useStore.js';
import { RailHead, SlipCard } from './fixture/edgeCards.jsx';
import { fixtureView } from './fixture/oddData.js';

// The three upcoming favourites we are surest about, at the bookmakers' average odds.
function strongestFavourites(fixtures) {
  return fixtures
    .filter((f) => f.probability?.odds?.odds)
    .map((f) => {
      const v = fixtureView(f);
      const { probabilities: p, odds } = f.probability;
      const home = p.home >= p.away;
      const team = home ? f.homeTeam : f.awayTeam;
      return {
        matchId: f.id, matchLabel: `${v.home} v ${v.away}`, marketType: '1X2', outcome: `${team.name} win`,
        odds: odds.odds[home ? 0 : 2], modelProbability: (home ? p.home : p.away) / 100, team, when: v.when, state: v.state,
      };
    })
    .filter((l) => l.state === 'upcoming')
    .sort((a, b) => b.modelProbability - a.modelProbability)
    .slice(0, 3);
}

export function SuggestedSlips({ fixtures = [] }) {
  const { addParlaySelection, clearParlay } = useStore();
  const legs = useMemo(() => strongestFavourites(fixtures), [fixtures]);
  if (legs.length < 2) return null;
  const load = () => {
    clearParlay();
    legs.forEach(({ matchId, matchLabel, marketType, outcome, odds, modelProbability }) =>
      addParlaySelection({ matchId, matchLabel, marketType, outcome, odds, modelProbability }));
  };
  return (
    <section style={{ padding: 16, borderTop: '1px solid var(--border-subtle)' }}>
      <RailHead title="Our strongest favourites">The results we are surest about among the coming matches.</RailHead>
      <SlipCard legs={legs} onLoad={load}
        odds={legs.reduce((x, l) => x * l.odds, 1)} chance={legs.reduce((x, l) => x * l.modelProbability, 1)} />
    </section>
  );
}
