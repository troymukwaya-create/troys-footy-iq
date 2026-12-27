import React from 'react';
import { Check, Plus } from 'lucide-react';
import { useMarkets } from '../hooks/useQueries.js';
import { useStore } from '../store/useStore.js';
import { track } from '../lib/analytics.js';
import { fixtureView } from './fixture/oddData.js';

const pct = (x) => `${(x * 100).toFixed(1)}%`;

/** Odds tab of a match: our chance, the bookmakers' chance, and their average odds. */
export function MarketsPanel({ fixture }) {
  const { data: markets = [], isLoading, isError, refetch } = useMarkets(fixture?.id);
  const { addParlaySelection, parlaySelections } = useStore();
  if (!fixture) return null;
  if (isLoading) return <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>{[176, 140].map((h) => <div key={h} className="skeleton" style={{ height: h }} />)}</div>;

  if (isError || !markets.length) {
    return (
      <div className="card" style={{ padding: '32px 20px', textAlign: 'center' }}>
        <p style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>{isError ? "We couldn't load the odds" : 'No bookmaker odds for this match'}</p>
        {isError
          ? <button type="button" className="btn btn-ghost" onClick={() => refetch()}>Try again</button>
          : <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>They usually reach us a few days before kickoff.</p>}
      </div>
    );
  }

  const v = fixtureView(fixture);
  const open = v.state === 'upcoming';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {markets.map((market) => (
        <div key={market.type} className="card" style={{ padding: '14px 16px 6px' }}>
          <h3 className="section-title">{market.label}</h3>
          <table className="data-table">
            <thead><tr><th scope="col">Result</th><th scope="col">Us</th><th scope="col">Bookmakers</th><th scope="col">Odds</th>{open && <th scope="col"><span className="sr-only">Add to the slip</span></th>}</tr></thead>
            <tbody>
              {market.outcomes.map((o) => {
                const outcome = market.type === '1X2' && o.name !== 'Draw' ? `${o.name} win` : o.name;
                const picked = parlaySelections.some((s) => s.matchId === fixture.id && s.marketType === market.type && s.outcome === outcome);
                return (
                  <tr key={o.name}>
                    <th scope="row">{o.name}</th>
                    <td style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{pct(o.model_probability)}</td>
                    <td>{pct(o.market_probability)}</td>
                    <td>{o.odds.toFixed(2)}</td>
                    {open && (
                      <td style={{ width: 40, paddingLeft: 0 }}>
                        <button type="button" className="icon-btn" aria-pressed={picked} aria-label={picked ? `Remove ${outcome} from the slip` : `Add ${outcome} to the slip`}
                          onClick={() => {
                            addParlaySelection({ matchId: fixture.id, matchLabel: `${v.home} v ${v.away}`, marketType: market.type, outcome, odds: o.odds, modelProbability: o.model_probability });
                            if (!picked) track('parlay_add_pick');
                          }}>
                          {picked ? <Check size={15} /> : <Plus size={15} />}
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ))}
      <p style={{ fontSize: 12, color: 'var(--text-tertiary)', lineHeight: 1.55, padding: '0 4px' }}>
        Odds are the average across bookmakers. Their percentages have the bookmaker's margin taken out.
      </p>
    </div>
  );
}
