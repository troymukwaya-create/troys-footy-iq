import React from 'react';
import { MiniForm } from './fixture/primitives.jsx';
import { GapBar } from './fixture/edgeCards.jsx';
import { pickOutcome } from './fixture/oddData.js';

// ─── THE NUMBERS BEHIND THE PREDICTION ──────────────────────────────
// Our chance against the bookmakers', both teams' form, and the recipe the
// number was made with. Each part shows only when its data exists.

const mono = { fontVariantNumeric: 'tabular-nums', fontFamily: 'var(--font-mono)' };

function Part({ title, children }) {
  return (
    <div style={{ padding: '16px 0 0', marginTop: 16, borderTop: '1px solid var(--border-default)' }}>
      <h4 style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-tertiary)', marginBottom: 12 }}>{title}</h4>
      {children}
    </div>
  );
}

function Form({ name, color, s }) {
  if (!s?.played) return null;
  const facts = [['Won', `${s.wins} of ${s.played}`], ['Scored per match', s.avgGoalsFor], ['Conceded per match', s.avgGoalsAgainst], ['Clean sheets', s.cleanSheets]];
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <span style={{ width: 8, height: 8, borderRadius: 2, background: color, flexShrink: 0 }} />
        <span style={{ fontSize: 13, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
      </div>
      <MiniForm form={s.form} size={18} />
      <dl style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 5 }}>
        {facts.filter(([, x]) => x != null).map(([k, x]) => (
          <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12 }}>
            <dt style={{ color: 'var(--text-tertiary)' }}>{k}</dt>
            <dd style={{ ...mono, fontWeight: 600 }}>{x}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function MatchEvidence({ prob, over, home, away, homeColor, awayColor, homeStats, awayStats }) {
  const p = prob?.probabilities;
  if (!p) return null;
  const pick = pickOutcome(p);
  const pickName = { home: `${home} win`, draw: 'Draw', away: `${away} win` }[pick];
  const market = prob.marketProbs?.[pick];
  const gap = prob.valueEdges?.[pick];
  const share = prob.marketWeight;

  return (
    <div className="card" style={{ padding: 18 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <h3 className="section-title">The numbers behind it</h3>
        <span style={{ fontSize: 13, fontWeight: 700 }}>{pickName} <span style={mono}>{p[pick].toFixed(1)}%</span></span>
      </div>

      {market != null && gap != null && (
        <Part title="Us and the bookmakers">
          <GapBar ours={p[pick]} market={market} color={{ home: homeColor, draw: '#8A94A6', away: awayColor }[pick]} h={9} />
          <div style={{ display: 'flex', justifyContent: 'space-between', ...mono, fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 11 }}>
            <span>Us {p[pick].toFixed(1)}%</span><span>Bookmakers {market.toFixed(1)}%</span>
          </div>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55, marginTop: 9 }}>
            {Math.abs(gap) < 1 ? 'We and the bookmakers agree on this one.'
              : gap > 0 ? `We make this ${gap.toFixed(1)} points likelier than the bookmakers do.`
              : `The bookmakers make this ${Math.abs(gap).toFixed(1)} points likelier than we do.`}
          </p>
        </Part>
      )}

      {(homeStats?.played || awayStats?.played) && (
        <Part title={`Last ${Math.max(homeStats?.played || 0, awayStats?.played || 0)} matches, newest first`}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 24 }}>
            <Form name={home} color={homeColor} s={homeStats} />
            <Form name={away} color={awayColor} s={awayStats} />
          </div>
        </Part>
      )}

      {prob.modelProbs && (
        <Part title="How we got the number">
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
            {market != null && share != null
              ? <>Our team ratings alone say <b style={{ ...mono, color: 'var(--text-primary)' }}>{prob.modelProbs[pick].toFixed(1)}%</b>. We mix them with the bookmakers' average, which gets {Math.round(share * 100)}% of the weight, and end at <b style={{ ...mono, color: 'var(--text-primary)' }}>{p[pick].toFixed(1)}%</b>.</>
              : over ? 'This came from our team ratings alone. We had no bookmaker odds for the match.'
              : 'This comes from our team ratings alone, because there are no bookmaker odds for the match yet. Once they arrive we mix them in and the number may move.'}
          </p>
        </Part>
      )}
    </div>
  );
}
