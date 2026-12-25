import React, { useMemo, useState } from 'react';
import { FixtureCard } from './FixtureCard.jsx';
import { fixtureView, byDay } from './fixture/oddData.js';

const heading = { fontSize: 13, fontWeight: 700, color: 'var(--text-secondary)', padding: '4px 6px', margin: '0 0 8px' };

const PAGE = 24; // weeks of matches at once would slow down phones

/** Live matches first, then what is next by day, then the results, folded. */
export function FixtureList({ fixtures = [], selectedId, onSelect, onPrefetch, emptyLabel = 'No matches' }) {
  const [shown, setShown] = useState(PAGE);
  const { live, upcoming, settled } = useMemo(() => {
    const sorted = [...fixtures].sort((a, b) => new Date(a.date) - new Date(b.date));
    const of = (state) => sorted.filter((f) => fixtureView(f).state === state);
    return { live: of('live'), upcoming: of('upcoming'), settled: of('settled').reverse() };
  }, [fixtures]);

  const card = (f) => (
    <FixtureCard key={f.id} fixture={f} isSelected={selectedId === f.id} onClick={() => onSelect?.(f)} onMouseEnter={onPrefetch ? () => onPrefetch(f.id) : undefined} />
  );

  if (!fixtures.length) return <p style={{ padding: '32px 12px', textAlign: 'center', fontSize: 13, color: 'var(--text-secondary)' }}>{emptyLabel}</p>;

  return (
    <div>
      {live.length > 0 && <section style={{ marginBottom: 18 }}><h2 style={heading}>Live now</h2>{live.map(card)}</section>}
      {byDay(upcoming.slice(0, shown)).map(([day, matches]) => <section key={day} style={{ marginBottom: 18 }}><h2 style={heading}>{day}</h2>{matches.map(card)}</section>)}
      {upcoming.length > shown && <button type="button" className="btn btn-ghost" style={{ width: '100%', marginBottom: 18 }} onClick={() => setShown(shown + PAGE)}>Show more matches</button>}
      {settled.length > 0 && (
        <details open={!live.length && !upcoming.length}>
          <summary style={{ ...heading, cursor: 'pointer' }}>Results ({settled.length})</summary>
          {settled.map(card)}
        </details>
      )}
    </div>
  );
}
