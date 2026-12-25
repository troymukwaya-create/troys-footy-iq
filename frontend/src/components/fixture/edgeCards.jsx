// ─── MARKET CARDS ───────────────────────────────────────────────────
// Our own number next to the bookmakers' chance, and the ready-made slip. We show
// the gap and never call it value: backing every result we rated higher than the
// bookmakers did lost money in the backtest (backend/config/clubBacktest.json).

import React from 'react';
import { T, disp, num } from './primitives.jsx';
import TeamMark from '../TeamMark.jsx';

const clip = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

export function RailHead({ title, children }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <h3 style={{ ...disp(15, 800), lineHeight: 1.2, color: T.t1 }}>{title}</h3>
      {children && <p style={{ fontSize: 12.5, lineHeight: 1.55, color: T.t2, margin: '7px 0 0' }}>{children}</p>}
    </div>
  );
}

// The bar is our chance, the white tick is the bookmakers' chance.
export function GapBar({ ours, market, color, h = 6 }) {
  return (
    <span aria-hidden style={{ display: 'block', position: 'relative', height: h, borderRadius: 99, background: 'rgba(255,255,255,0.1)' }}>
      <span style={{ display: 'block', width: Math.min(ours, 100) + '%', height: '100%', borderRadius: 99, background: color }} />
      <span style={{ position: 'absolute', left: `calc(${Math.min(market, 100)}% - 1px)`, top: -4, bottom: -4, width: 2.5, borderRadius: 2, background: '#fff', boxShadow: '0 0 0 1.5px ' + T.raised }} />
    </span>
  );
}

// One match where we and the bookmakers disagree.
export function GapRow({ c, onClick }) {
  return (
    <button type="button" className="rail-call" onClick={onClick}
      style={{ display: 'flex', gap: 12, width: '100%', textAlign: 'left', padding: '13px 14px', borderRadius: 12, background: T.raised, border: '1px solid ' + T.b2 }}>
      <TeamMark name={c.team.name} crest={c.team.crest} size={30} />
      <span style={{ flex: 1, minWidth: 0, display: 'block' }}>
        <span style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ fontSize: 13.5, fontWeight: 700, color: T.t1, ...clip }}>{c.team.name} win</span>
          <span style={{ ...num(12, 600), color: T.t1, flexShrink: 0 }}>{c.gap > 0 ? '+' : '−'}{Math.abs(c.gap).toFixed(1)} pts</span>
        </span>
        <span style={{ display: 'block', fontSize: 11.5, color: T.t3, margin: '2px 0 11px', ...clip }}>v {c.opponent} · {c.when}</span>
        <GapBar ours={c.ours} market={c.market} color={c.color} />
        <span style={{ display: 'flex', justifyContent: 'space-between', marginTop: 9, ...num(11, 500), color: T.t2 }}>
          <span>Our number {c.ours.toFixed(1)}%</span>
          <span>Bookmakers {c.market.toFixed(1)}%</span>
        </span>
      </span>
    </button>
  );
}

const Stat = ({ name, value }) => (
  <span style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
    <span style={{ fontSize: 11.5, color: T.t3 }}>{name}</span>
    <span style={{ ...num(19, 600), color: T.t1 }}>{value}</span>
  </span>
);

// A ready-made slip, every pick visible before it is loaded.
export function SlipCard({ legs, odds, chance, onLoad }) {
  return (
    <div style={{ padding: 14, borderRadius: 14, background: T.raised, border: '1px solid ' + T.b2 }}>
      {legs.map((l) => (
        <div key={l.matchId} style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '7px 0' }}>
          <TeamMark name={l.team.name} crest={l.team.crest} size={26} />
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 13, fontWeight: 700, color: T.t1, ...clip }}>{l.outcome}</span>
            <span style={{ display: 'block', fontSize: 11.5, color: T.t3, ...clip }}>{l.when} · we say {Math.round(l.modelProbability * 100)}%</span>
          </span>
          <span style={{ ...num(13, 600), color: T.t1 }}>{l.odds.toFixed(2)}</span>
        </div>
      ))}
      <div style={{ display: 'flex', gap: 28, margin: '10px 0 14px', paddingTop: 14, borderTop: '1px solid ' + T.b2 }}>
        <Stat name={`All ${legs.length} land`} value={`${Math.round(chance * 100)}%`} />
        <Stat name="Combined odds" value={odds.toFixed(2)} />
      </div>
      <button type="button" className="btn btn-ghost" style={{ width: '100%' }} onClick={onLoad}>Load into the slip</button>
    </div>
  );
}
