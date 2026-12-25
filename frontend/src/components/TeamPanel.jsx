import React from 'react';
import { ChevronLeft } from 'lucide-react';
import { useTeamInfo, useTeamFixtures } from '../hooks/useQueries.js';
import { fixtureView } from './fixture/oddData.js';
import { disp } from './fixture/primitives.jsx';
import { MatchCard, Grid, EmptyState } from './MatchGrid.jsx';
import TeamMark from './TeamMark.jsx';
import FlagBleed from './FlagBleed.jsx';
import { SkeletonCard } from './ui/SkeletonLoader.jsx';

/** A club's page (?team=<id>): what is next and the latest results. */
export function TeamPanel({ teamId, onSelectFixture, onBack }) {
  const { data: info, isLoading, isError, refetch } = useTeamInfo(teamId);
  const { data: fixtures = [], isLoading: loadingMatches } = useTeamFixtures(teamId);
  const sorted = [...fixtures].sort((a, b) => new Date(a.date) - new Date(b.date));
  const settled = (f) => fixtureView(f).state === 'settled';
  const parts = [['Next matches', sorted.filter((f) => !settled(f))], ['Results', sorted.filter(settled).reverse()]];

  if (isError) return <div style={{ padding: 24 }}><EmptyState title="We couldn't find this team" sub="It may not play in a league we follow." onRetry={refetch} /></div>;

  return (
    <div style={{ padding: 'clamp(14px, 3.5vw, 28px) clamp(12px, 4vw, 24px)' }}>
      <header className="card" style={{ position: 'relative', overflow: 'hidden', isolation: 'isolate', display: 'flex', alignItems: 'center', gap: 16, padding: 'clamp(16px, 4vw, 26px)', marginBottom: 26, minHeight: 104 }}>
        <FlagBleed homeCrest={info?.logo} awayCrest={info?.logo} opacity={0.42} />
        <button type="button" className="icon-btn" onClick={onBack} aria-label="Back" style={{ background: 'var(--bg-surface)' }}><ChevronLeft size={18} /></button>
        <TeamMark name={info?.name} crest={info?.logo} size={58} />
        <div>
          <h1 style={{ fontSize: 'clamp(20px, 5vw, 30px)', fontWeight: 800, lineHeight: 1.1 }}>{info?.name}</h1>
          <p style={{ fontSize: 13, marginTop: 4 }}>{info?.country}</p>
        </div>
      </header>
      {isLoading || loadingMatches ? <Grid><SkeletonCard /><SkeletonCard /></Grid>
        : fixtures.length === 0 ? <EmptyState title="No matches for this team yet" />
        : parts.filter(([, m]) => m.length).map(([title, matches]) => (
          <section key={title} style={{ marginBottom: 30 }}>
            <h2 style={{ ...disp(17, 700), marginBottom: 13 }}>{title}</h2>
            <Grid>{matches.map((f) => <MatchCard key={f.id} fixture={f} onSelect={onSelectFixture} dated />)}</Grid>
          </section>
        ))}
    </div>
  );
}
