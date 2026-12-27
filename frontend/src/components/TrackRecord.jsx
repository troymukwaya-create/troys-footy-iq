import React from 'react';
import { CheckCircle2, XCircle, CircleDot, AlertCircle } from 'lucide-react';
import { useRecentResults } from '../hooks/useQueries.js';
import TeamMark from './TeamMark.jsx';
import { chances } from './fixture/oddData.js';

// A match is graded by the chance we gave the result that happened: red is only for
// results we rated unlikely. See backend/engine/grading.js.
const TIER = {
  ON_READ: ['Called', 'var(--success)', CheckCircle2],
  IN_RANGE: ['Not called', '#9AA4B5', CircleDot],
  AGAINST: ['Not called', '#D99A2B', AlertCircle],
  MISSED: ['Missed', 'var(--danger)', XCircle],
};
const mono = { fontVariantNumeric: 'tabular-nums', fontFamily: 'var(--font-mono)' };
const clip = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

// the full name, or the three-letter code on a phone
const TeamName = ({ name, code }) => code
  ? <><span className="name-long" style={clip}>{name}</span><span className="name-short">{code}</span></>
  : <span style={clip}>{name}</span>;

/** The latest graded predictions, newest first. Renders nothing until one exists. */
export default function TrackRecord({ onSelect }) {
  const { data: rows = [] } = useRecentResults();
  return rows.length ? <ResultList title="Latest graded predictions" rows={rows} onSelect={onSelect} /> : null;
}

/** Graded predictions as /api/results/recent gives them. */
export function ResultList({ title, rows, onSelect }) {
  return (
    <div className="card" style={{ padding: 'clamp(16px, 4vw, 22px) clamp(10px, 3vw, 18px) 8px' }}>
      <h3 className="section-title" style={{ padding: '0 6px' }}>{title}</h3>
      <ul>
        {rows.map((r) => {
          const [name, color, Icon] = TIER[r.grade?.outcome?.tier] || TIER.MISSED;
          const p = chances({ home: r.prob_home, away: r.prob_away });
          const result = { HOME: [`${r.home_team} win`, p.home], DRAW: ['a draw', p.draw], AWAY: [`${r.away_team} win`, p.away] };
          const [said, saidPct] = result[r.predicted_outcome];
          const happened = { HOME: r.home_team, DRAW: 'the draw', AWAY: r.away_team }[r.actual_outcome];
          const happenedPct = result[r.actual_outcome][1];
          return (
            <li key={r.match_external_id} style={{ borderTop: '1px solid var(--border-default)' }}>
              <button type="button" className="result-row" onClick={() => onSelect?.({ id: r.match_external_id })}>
                <Icon size={18} color={color} style={{ flexShrink: 0 }} aria-hidden />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 700 }}>
                    <TeamMark name={r.home_team} crest={r.home_crest} size={20} /><TeamName name={r.home_team} code={r.home_tla} />
                    <span style={{ ...mono, flexShrink: 0 }}>{r.ft_home_goals ?? r.home_goals}-{r.ft_away_goals ?? r.away_goals}</span>
                    <TeamName name={r.away_team} code={r.away_tla} /><TeamMark name={r.away_team} crest={r.away_crest} size={20} />
                  </span>
                  <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 4 }}>
                    We said {said}, {saidPct}%{r.prediction_correct ? '' : `, and gave ${happened} ${happenedPct}%`}{r.grade?.scoreline?.tier === 'EXACT' ? ', and had the exact score' : ''}. <span style={{ whiteSpace: 'nowrap' }}>{new Date(r.match_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>
                  </span>
                  {r.review && <span style={{ display: 'block', fontSize: 12.5, marginTop: 2 }}>{r.review}</span>}
                </span>
                <span style={{ fontSize: 12.5, fontWeight: 600, color, flexShrink: 0 }}>{name}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
