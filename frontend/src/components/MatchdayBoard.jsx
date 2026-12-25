import React, { useMemo } from 'react';
import { ChevronRight } from 'lucide-react';
import { LEAGUES, leagueOf } from '../constants/leagues.js';
import { fixtureView, dayLabel } from './fixture/oddData.js';
import { disp } from './fixture/primitives.jsx';
import { MatchOfDay } from './fixture/homeCards.jsx';
import { MatchCard, Grid } from './MatchGrid.jsx';
import LeagueMark from './LeagueMark.jsx';

const rank = (f) => LEAGUES.findIndex((l) => l.code === f.league?.code);
const byKickoff = (a, b) => new Date(a.date) - new Date(b.date);

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

/** The home board: one featured match, then what is live, then the next matchday by league. */
export function MatchdayBoard({ fixtures = [], onSelect, onSelectLeague }) {
  const { hero, live, day, groups, played } = useMemo(() => {
    const state = (f) => fixtureView(f).state;
    const sorted = [...fixtures].sort(byKickoff);
    const live = sorted.filter((f) => state(f) === 'live');
    const upcoming = sorted.filter((f) => state(f) === 'upcoming');
    const day = upcoming[0] && dayLabel(upcoming[0].date);
    const slate = upcoming.filter((f) => dayLabel(f.date) === day);
    // the biggest league playing, then the earliest kickoff
    const hero = [...live, ...slate].filter((f) => f.probability).sort((a, b) => rank(a) - rank(b) || byKickoff(a, b))[0];
    const rest = (list) => list.filter((f) => f !== hero);
    return {
      hero, day,
      live: rest(live),
      groups: LEAGUES.map((l) => [l.code, rest(slate).filter((f) => f.league?.code === l.code)]).filter(([, m]) => m.length),
      played: sorted.filter((f) => state(f) === 'settled' && dayLabel(f.date) === 'Today').reverse(),
    };
  }, [fixtures]);

  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const total = groups.reduce((n, [, m]) => n + m.length, 0) + (hero && fixtureView(hero).state === 'upcoming' ? 1 : 0);

  return (
    <section aria-label="Matches">
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ ...disp('clamp(26px, 6.4vw, 38px)', 800), lineHeight: 1.08 }}>{greeting()}</h1>
        <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginTop: 9 }}>
          {today}.{day && (day === 'Today' ? ` ${total} ${total === 1 ? 'match' : 'matches'} still to come.` : ` Next matches: ${day.replace('Tomorrow', 'tomorrow')}.`)}
        </p>
      </div>

      {hero && <MatchOfDay fixture={hero} onSelect={() => onSelect?.(hero)} />}

      {live.length > 0 && (
        <div style={{ marginBottom: 30 }}>
          <h2 style={{ ...disp(17, 700), display: 'flex', alignItems: 'center', gap: 9, marginBottom: 13 }}>
            <span className="odd-pulse" style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--accent)' }} />Live now
          </h2>
          <Grid>{live.map((f) => <MatchCard key={f.id} fixture={f} onSelect={onSelect} />)}</Grid>
        </div>
      )}

      {groups.map(([code, matches]) => (
        <div key={code} style={{ marginBottom: 30 }}>
          <h2 style={{ marginBottom: 13 }}>
            <button type="button" className="league-heading" onClick={() => onSelectLeague?.({ code })}>
              <LeagueMark code={code} size={28} />
              <span>{leagueOf(code).name}</span>
              <span className="sub">{dayLabel(matches[0].date, 'short')}</span>
              <ChevronRight size={16} aria-hidden style={{ marginLeft: 'auto' }} />
            </button>
          </h2>
          <Grid>{matches.map((f) => <MatchCard key={f.id} fixture={f} onSelect={onSelect} />)}</Grid>
        </div>
      ))}

      {played.length > 0 && (
        <details style={{ marginBottom: 30 }}>
          <summary className="card" style={{ padding: '13px 16px', cursor: 'pointer', fontSize: 13.5, fontWeight: 600 }}>Today's results ({played.length})</summary>
          <div style={{ marginTop: 14 }}><Grid>{played.map((f) => <MatchCard key={f.id} fixture={f} onSelect={onSelect} />)}</Grid></div>
        </details>
      )}
    </section>
  );
}

export default MatchdayBoard;
