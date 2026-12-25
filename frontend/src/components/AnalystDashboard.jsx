import React from 'react';
import { AccuracyPanel } from './AccuracyPanel.jsx';
import TrackRecord from './TrackRecord.jsx';
import MatchdayBoard from './MatchdayBoard.jsx';
import { LeagueView } from './LeagueView.jsx';
import { MatchGrid, EmptyState } from './MatchGrid.jsx';
import { disp } from './fixture/primitives.jsx';
import { leagueOf } from '../constants/leagues.js';

const page = { padding: 'clamp(16px, 3.5vw, 28px) clamp(12px, 4vw, 24px)' };
const FILTERS = {
  LIVE: ['Live now', 'Nothing is being played right now'],
  TODAY: ["Today's matches", 'No matches today'],
  TOMORROW: ["Tomorrow's matches", 'No matches tomorrow'],
};

/** Center column when no match or team is open: home, a league, or a day filter. */
export function AnalystDashboard({ fixtures = [], onSelect, onSelectLeague, onSelectTeam, activeLeague = 'ALL', isError, onRetry }) {
  const league = leagueOf(activeLeague);
  if (league) return <LeagueView key={league.code} league={league} onSelect={onSelect} onSelectTeam={onSelectTeam} />;

  const filter = FILTERS[activeLeague];
  if (filter) {
    return (
      <div style={page}>
        <h1 style={{ ...disp('clamp(24px, 5.6vw, 32px)', 800), lineHeight: 1.1, marginBottom: 22 }}>{filter[0]}</h1>
        {fixtures.length
          ? <MatchGrid fixtures={[...fixtures].sort((a, b) => new Date(a.date) - new Date(b.date))} onSelect={onSelect} />
          : <EmptyState title={filter[1]} sub="Pick a league to see its next matches." />}
      </div>
    );
  }

  return (
    <div style={page}>
      {fixtures.length
        ? <MatchdayBoard fixtures={fixtures} onSelect={onSelect} onSelectLeague={onSelectLeague} />
        : <EmptyState title={isError ? "We couldn't load the matches" : 'No matches to show yet'} sub={isError ? 'Check your connection and try again.' : 'New fixtures appear here as soon as they are announced.'} onRetry={onRetry} />}

      <section id="receipts" style={{ marginTop: 40, scrollMarginTop: 70 }}>
        <h2 style={{ ...disp('clamp(20px, 5vw, 26px)', 800), lineHeight: 1.15 }}>Our track record</h2>
        <p style={{ fontSize: 14, color: 'var(--text-secondary)', margin: '8px 0 18px', maxWidth: 620 }}>Every prediction is recorded before kickoff and graded after the match, right or wrong.</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <AccuracyPanel />
          <TrackRecord onSelect={onSelect} />
        </div>
      </section>
    </div>
  );
}
