import React, { useState } from 'react';
import { X, Plus, Minus, Bookmark, Send } from 'lucide-react';
import { useStore } from '../store/useStore.js';
import { useAuth } from '../hooks/useAuth.js';
import { TransferSheet } from './TransferSheet.jsx';
import { RailHead } from './fixture/edgeCards.jsx';

const mono = { fontFamily: 'var(--font-mono)', fontVariantNumeric: 'tabular-nums' };
const row = { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, fontSize: 12.5, color: 'var(--text-secondary)' };
const product = (xs) => xs.reduce((a, b) => a * b, 1);

/** The slip: picks from any match, the odds together, and the chance that all of them land. */
export function ParlayBuilderPanel() {
  const { parlaySelections, removeParlaySelection, clearParlay } = useStore();
  const { user, methods, openAuth, authedFetch } = useAuth();
  const [stake, setStake] = useState(10);
  const [saveState, setSaveState] = useState(null); // 'saved' | 'failed'
  const [transferOpen, setTransferOpen] = useState(false);

  if (!parlaySelections.length) {
    return (
      <section style={{ padding: 16, borderTop: '1px solid var(--border-subtle)' }}>
        <RailHead title="Your slip">Open a match and add a pick from its Odds tab, or load our favourites above. We work out the chance that everything lands.</RailHead>
      </section>
    );
  }

  const legs = parlaySelections.map((s) => ({ ...s, odds: Number(s.odds) || 1, modelProb: s.modelProbability ?? null }));
  const rated = legs.every((l) => l.modelProb != null);
  const totals = {
    combinedOdds: product(legs.map((l) => l.odds)),
    marketImpliedPct: 100 * product(legs.map((l) => 1 / l.odds)),
    modelImpliedPct: rated ? 100 * product(legs.map((l) => l.modelProb)) : null,
  };

  const save = async () => {
    if (!user) return openAuth();
    const body = {
      combinedOdds: totals.combinedOdds,
      legs: legs.map(({ matchId, matchLabel, marketType, outcome, odds, modelProb }) => ({ matchId, matchLabel, marketType, outcome, odds, modelProbability: modelProb })),
    };
    const ok = await authedFetch('/slips', { method: 'POST', body }).then((r) => r.ok, () => false);
    setSaveState(ok ? 'saved' : 'failed');
    setTimeout(() => setSaveState(null), 3000);
  };

  return (
    <section className="slip" style={{ padding: 16, borderTop: '1px solid var(--border-subtle)' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
        <RailHead title={`Your slip (${legs.length})`} />
        <button type="button" className="link-btn" onClick={clearParlay}>Clear all</button>
      </div>

      <ul style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
        {legs.map((leg) => (
          <li key={leg.matchId} className="card-raised" style={{ padding: '11px 8px 12px 13px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 13.5, fontWeight: 700 }}>{leg.outcome}</span>
                <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text-tertiary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{leg.matchLabel}</span>
              </span>
              <span style={{ ...mono, fontSize: 14, fontWeight: 600 }}>{leg.odds.toFixed(2)}</span>
              <button type="button" className="icon-btn" onClick={() => removeParlaySelection(leg.matchId)} aria-label={`Remove ${leg.outcome}`}><X size={15} /></button>
            </div>
            <div style={{ ...mono, fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 7 }}>
              {leg.modelProb != null && `We say ${(leg.modelProb * 100).toFixed(1)}% · `}odds imply {(100 / leg.odds).toFixed(1)}%
            </div>
          </li>
        ))}
      </ul>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
        <div style={row}><span>Combined odds</span><strong style={{ ...mono, fontSize: 15, color: 'var(--text-primary)' }}>{totals.combinedOdds.toFixed(2)}</strong></div>
        {rated && <div style={row}><span>All land, by our numbers</span><strong style={{ ...mono, fontSize: 15, color: 'var(--text-primary)' }}>{totals.modelImpliedPct.toFixed(1)}%</strong></div>}
        <div style={row}><span>All land, by the odds</span><strong style={{ ...mono, fontSize: 15, color: 'var(--text-primary)' }}>{totals.marketImpliedPct.toFixed(1)}%</strong></div>
        <div style={{ ...row, alignItems: 'center' }}>
          <span>Stake</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <button type="button" className="icon-btn" onClick={() => setStake((s) => Math.max(5, s - 5))} aria-label="Lower the stake"><Minus size={14} /></button>
            <span style={{ ...mono, minWidth: 40, textAlign: 'center', fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>{stake}</span>
            <button type="button" className="icon-btn" onClick={() => setStake((s) => s + 5)} aria-label="Raise the stake"><Plus size={14} /></button>
          </span>
        </div>
        <div style={row}><span>Paid out if all land</span><strong style={{ ...mono, fontSize: 15, color: 'var(--text-primary)' }}>{(stake * totals.combinedOdds).toFixed(2)}</strong></div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, margin: '18px 0 12px' }}>
        <button type="button" className="btn" onClick={() => setTransferOpen(true)}><Send size={14} /> Share or copy the slip</button>
        {(user || methods.email || methods.google) && <button type="button" className="btn btn-ghost" onClick={save}><Bookmark size={14} /> {saveState === 'saved' ? 'Saved' : user ? 'Save to my slips' : 'Sign in to save'}</button>}
        {saveState === 'failed' && <p role="alert" style={{ fontSize: 12, color: 'var(--danger)' }}>We couldn't save the slip. Please try again.</p>}
      </div>
      <p style={{ fontSize: 11.5, color: 'var(--text-tertiary)', lineHeight: 1.55 }}>
        Every pick you add also adds a bookmaker's margin. Oddyessa doesn't take bets. 18+, play responsibly.
      </p>

      <TransferSheet open={transferOpen} onClose={() => setTransferOpen(false)} legs={legs} totals={totals} />
    </section>
  );
}
