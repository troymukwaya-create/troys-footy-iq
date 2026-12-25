import React from 'react';
import { leagueOf } from '../constants/leagues.js';

// A league's emblem on a light plate, because most of them are drawn in dark ink.
export default function LeagueMark({ code, size = 26 }) {
  const league = leagueOf(code);
  if (!league) return null;
  return (
    <span aria-hidden style={{ width: size, height: size, borderRadius: Math.round(size * 0.24), background: '#F4F4F2', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden' }}>
      <img src={league.emblem} alt="" loading="lazy" style={{ width: '76%', height: '76%', objectFit: 'contain' }} onError={(e) => { e.currentTarget.style.display = 'none'; }} />
    </span>
  );
}
