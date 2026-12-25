import React from 'react';

const mono = { fontVariantNumeric: 'tabular-nums', fontFamily: 'var(--font-mono)' };
const ROWS = [
  ['xg', 'Chances, worth in goals', (x) => x.toFixed(1)], ['possession', 'Possession', (x) => `${x}%`],
  ['attempts', 'Shots'], ['shots', 'Shots on target'], ['corners', 'Corners'],
];
const EVENT = {
  goal: 'Goal', penalty_goal: 'Penalty scored', own_goal: 'Own goal', penalty_missed: 'Penalty missed',
  red_card: 'Red card', second_yellow_card: 'Second yellow card',
};

/** Both sides' numbers from a match, during play or after it. Shows only what was measured. */
export function MatchStats({ stats, live, home, away, homeColor, awayColor }) {
  const rows = ROWS.filter(([key]) => stats?.[key]);
  const events = stats?.events || [];
  if (!rows.length && !events.length) return null;
  return (
    <section className="card" style={{ padding: 18 }}>
      <h3 className="section-title">{live ? 'The match so far' : 'The match in numbers'}</h3>
      {rows.length > 0 && (
        <dl style={{ display: 'grid', gap: 13 }}>
          {rows.map(([key, name, show = String]) => {
            const [h, a] = stats[key], total = h + a || 1;
            return (
              <div key={key}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'baseline', gap: 10 }}>
                  <dd style={{ ...mono, fontSize: 14, fontWeight: h >= a ? 700 : 500 }}><span className="sr-only">{home} </span>{show(h)}</dd>
                  <dt style={{ gridColumn: 2, gridRow: 1, fontSize: 12.5, color: 'var(--text-secondary)' }}>{name}</dt>
                  <dd style={{ ...mono, fontSize: 14, fontWeight: a >= h ? 700 : 500, textAlign: 'right' }}><span className="sr-only">{away} </span>{show(a)}</dd>
                </div>
                <div aria-hidden style={{ display: 'flex', gap: 3, height: 6, marginTop: 6 }}>
                  <span style={{ flex: `${h / total} 1 0`, minWidth: 2, borderRadius: 3, background: homeColor }} />
                  <span style={{ flex: `${a / total} 1 0`, minWidth: 2, borderRadius: 3, background: awayColor }} />
                </div>
              </div>
            );
          })}
        </dl>
      )}
      {events.length > 0 && (
        <ul style={{ marginTop: rows.length ? 18 : 0 }}>
          {events.map((e, i) => (
            <li key={i} style={{ display: 'grid', gridTemplateColumns: '52px 8px minmax(0,1fr) auto', alignItems: 'baseline', gap: 10, padding: '9px 0', borderTop: '1px solid var(--border-default)', fontSize: 13 }}>
              <span style={{ ...mono, color: 'var(--text-secondary)' }}>{e.minute}</span>
              <span aria-hidden style={{ width: 8, height: 8, borderRadius: 2, background: e.side === 'home' ? homeColor : awayColor }} />
              <span><b style={{ fontWeight: 600 }}>{EVENT[e.type]}</b><span style={{ color: 'var(--text-secondary)' }}>, {e.player ? `${e.player}, ` : ''}{e.side === 'home' ? home : away}</span></span>
              <span style={{ ...mono, fontWeight: 600 }}>{e.score && `${e.score[0]}-${e.score[1]}`}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
