import React, { useState } from 'react';
import { useLeague } from '../hooks/useQueries.js';
import { NO_PREDICTIONS } from '../constants/leagues.js';
import { MatchGrid, EmptyState } from './MatchGrid.jsx';
import { SkeletonCard } from './ui/SkeletonLoader.jsx';
import { MiniForm } from './fixture/primitives.jsx';
import LeagueMark from './LeagueMark.jsx';
import TeamMark from './TeamMark.jsx';
import FlagBleed from './FlagBleed.jsx';

const TABS = [['next', 'Matches'], ['table', 'Table'], ['latest', 'Results']];

/** A league's page: next matches, table and latest results. */
export function LeagueView({ league, onSelect, onSelectTeam }) {
  const { data, isLoading, isError, refetch } = useLeague(league.code);
  const [tab, setTab] = useState('next');
  const [first, second] = data?.table || [];

  return (
    <div style={{ padding: 'clamp(14px, 3.5vw, 28px) clamp(12px, 4vw, 24px)' }}>
      <header className="card" style={{ position: 'relative', overflow: 'hidden', isolation: 'isolate', display: 'flex', alignItems: 'center', gap: 18, padding: 'clamp(20px, 5vw, 32px) clamp(16px, 4vw, 28px)', marginBottom: 14 }}>
        <FlagBleed homeCrest={first?.crest} awayCrest={second?.crest} opacity={0.42} />
        <LeagueMark code={league.code} size={60} />
        <div>
          <h1 style={{ fontSize: 'clamp(22px, 5.4vw, 32px)', fontWeight: 800, lineHeight: 1.1 }}>{league.name}</h1>
          <p style={{ fontSize: 13, color: 'var(--text-primary)', marginTop: 5 }}>
            {league.country}{first?.played > 0 && `. ${first.name} lead on ${first.points} points`}
          </p>
        </div>
      </header>

      <div role="tablist" aria-label={league.name} className="tabs">
        {TABS.map(([id, name]) => (
          <button key={id} type="button" role="tab" id={`league-${id}`} aria-selected={tab === id} aria-controls="league-panel" onClick={() => setTab(id)}>{name}</button>
        ))}
      </div>

      <div role="tabpanel" id="league-panel" aria-labelledby={`league-${tab}`} key={tab} className="animate-fade-in">
        {isLoading ? <div style={{ display: 'grid', gap: 14 }} aria-busy="true"><SkeletonCard /><SkeletonCard /><SkeletonCard /></div>
          : isError ? <EmptyState title={`We couldn't load the ${league.name}`} onRetry={refetch} />
          : tab === 'table' ? (data.table.length ? <Table rows={data.table} onSelectTeam={onSelectTeam} /> : <EmptyState title="No table yet" sub="It appears once the season is under way." />)
          : data[tab].length ? (
            <>
              {tab === 'next' && NO_PREDICTIONS[league.code] && <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 20, maxWidth: 620 }}>{NO_PREDICTIONS[league.code]}</p>}
              <MatchGrid fixtures={data[tab]} onSelect={onSelect} />
            </>
          )
          : <EmptyState title={tab === 'next' ? 'No matches scheduled' : 'No results yet'} sub="New fixtures show up here as soon as they are announced." />}
      </div>
    </div>
  );
}

/** The table. `marked` holds the ids of teams to point out; `compact` keeps only the main columns. */
export function Table({ rows, onSelectTeam, compact, marked = [] }) {
  return (
    <div className="card" style={{ padding: '6px clamp(10px, 3vw, 18px) 8px' }}>
      <table className={`data-table league-table ${compact ? 'compact' : ''}`}>
        <thead>
          <tr>
            <th scope="col" aria-label="Position">#</th><th scope="col">Team</th>
            <th scope="col"><abbr title="Played">P</abbr></th>
            <th scope="col" className="wide"><abbr title="Won">W</abbr></th>
            <th scope="col" className="wide"><abbr title="Drawn">D</abbr></th>
            <th scope="col" className="wide"><abbr title="Lost">L</abbr></th>
            <th scope="col" className="wide"><abbr title="Goals for and against">Goals</abbr></th>
            <th scope="col"><abbr title="Goal difference">GD</abbr></th>
            <th scope="col"><abbr title="Points">Pts</abbr></th>
            <th scope="col" className="wide">Form, latest first</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={marked.includes(r.id) ? 'marked' : ''}>
              <td>{r.rank}</td>
              <th scope="row">
                <button type="button" onClick={() => onSelectTeam?.({ id: r.id, name: r.name })}>
                  <TeamMark name={r.name} crest={r.crest} size={compact ? 18 : 24} /><span>{r.name}</span>
                </button>
              </th>
              <td>{r.played}</td>
              <td className="wide">{r.won}</td><td className="wide">{r.drawn}</td><td className="wide">{r.lost}</td>
              <td className="wide">{r.goalsFor}:{r.goalsAgainst}</td>
              <td>{r.goalDiff > 0 ? '+' : ''}{r.goalDiff}</td>
              <td className="points">{r.points}</td>
              <td className="wide"><span style={{ display: 'inline-block' }}><MiniForm form={r.form} size={18} /></span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
