import React from 'react';
import { LEAGUES } from '../constants/leagues.js';
import LeagueMark from './LeagueMark.jsx';

const QUICK = [['ALL', 'Home'], ['LIVE', 'Live'], ['TODAY', 'Today'], ['TOMORROW', 'Tomorrow']];

/** Day filters and the league list. The choice lives in the URL (?league=). */
export function LeagueSidebar({ fixtures = [], liveMatches = [], activeLeague, onSelectLeague }) {
  const today = new Date().toDateString();
  const count = (code) => fixtures.filter((f) => f.league?.code === code && new Date(f.date).toDateString() === today).length;
  const button = (code) => ({ type: 'button', 'aria-current': activeLeague === code ? 'page' : undefined, onClick: () => onSelectLeague?.({ code }) });

  return (
    <nav aria-label="Leagues and days" style={{ borderBottom: '1px solid var(--border-default)', padding: '12px 0 10px' }}>
      <div className="day-filter">
        {QUICK.map(([code, name]) => (
          <button key={code} {...button(code)}>
            {name}{code === 'LIVE' && liveMatches.length > 0 && <span className="count">{liveMatches.length}</span>}
          </button>
        ))}
      </div>
      <div className="league-list">
        {LEAGUES.map(({ code, name }) => {
          const n = count(code);
          return (
            <button key={code} className="league-link" {...button(code)}>
              <LeagueMark code={code} size={26} />
              <span>{name}</span>
              {n > 0 && <span className="count" title={`${n} today`}>{n}</span>}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
