// The featured match at the top of the home board.

import React, { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { VersusHero, ProbViz, FlagBleedBg, T, disp, num } from './primitives.jsx';
import { fixtureView, matchRead } from './oddData.js';
import { scorelineSummary } from '../../lib/scoreline.js';

const clip = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

export function MatchOfDay({ fixture, onSelect }) {
  const v = fixtureView(fixture);
  const { confident, score } = scorelineSummary(fixture.probability);
  const live = v.state === 'live';
  return (
    <button type="button" className="home-card" onClick={onSelect}
      style={{ position: 'relative', display: 'block', width: '100%', textAlign: 'left', background: T.raised, border: '1px solid ' + T.b2, borderRadius: 18, overflow: 'hidden', isolation: 'isolate', marginBottom: 30 }}>
      <FlagBleedBg v={v} opacity={0.2} />
      <VersusHero v={v} t={{ accent: T.accent }} h={196} seam={[58, 42]} disc={32} meta codes codeSize={26} discTop={48} />
      <span style={{ display: 'block', padding: '16px clamp(16px, 4vw, 26px) 22px' }}>
        <span style={{ display: 'flex', alignItems: 'baseline', gap: 9, ...disp('clamp(18px, 4.8vw, 25px)', 800), lineHeight: 1.2, color: T.t1 }}>
          <span style={clip}>{v.home}</span>
          <span style={{ color: T.t3, fontWeight: 500, fontSize: '0.68em' }}>v</span>
          <span style={clip}>{v.away}</span>
        </span>
        <span style={{ display: 'block', ...num(12.5, 500), lineHeight: 1.5, color: T.t2, margin: '6px 0 18px' }}>
          {live ? 'Live now' : <>{v.when}<Countdown date={fixture.date} /></>}
        </span>
        <ProbViz prob={v.prob} colorMode="nation" homeColor={v.pal.home.bar} awayColor={v.pal.away.bar} density={5} score={v.score} state={v.state} names={[v.homeCode, v.awayCode]} />
        <span style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', marginTop: 18 }}>
          <span style={{ fontSize: 14, lineHeight: 1.5, color: T.t2 }}>{live ? 'Our chances before kickoff.' : `${matchRead(v)}.${confident ? ` Likeliest score ${score}.` : ''}`}</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13.5, fontWeight: 700, color: T.t1 }}>Full analysis <ArrowRight size={15} color={T.accent} aria-hidden /></span>
        </span>
      </span>
    </button>
  );
}

/** "in 41 min", "in 3 h 12 min", "in 2 days". Ticks every half minute. */
function Countdown({ date }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  const min = Math.floor((new Date(date) - now) / 60000);
  if (min <= 0) return null;
  return min < 60 ? ` · in ${min} min` : min < 48 * 60 ? ` · in ${Math.floor(min / 60)} h ${min % 60} min` : ` · in ${Math.floor(min / 1440)} days`;
}
