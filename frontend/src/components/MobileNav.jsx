import React from 'react';
import { GlassKickoff, GlassPitch, GlassEdge } from './GlassTabIcons.jsx';
import { useStore } from '../store/useStore.js';

const TABS = [['home', GlassKickoff, 'Home'], ['leagues', GlassPitch, 'Leagues'], ['ai', GlassEdge, 'Odds']];

/** Bottom bar on phones and tablets. Desktop shows all three columns at once. */
export function MobileNav({ activeTab, onTabChange }) {
  const picks = useStore((s) => s.parlaySelections.length);
  return (
    <nav className="mobile-nav" aria-label="Sections">
      {TABS.map(([id, Icon, label]) => (
        <button key={id} type="button" onClick={() => onTabChange(id)} aria-current={activeTab === id ? 'page' : undefined}>
          <Icon size={22} active={activeTab === id} aria-hidden="true" />
          {label}
          {id === 'ai' && picks > 0 && <span className="count" aria-label={`${picks} in your slip`}>{picks}</span>}
        </button>
      ))}
    </nav>
  );
}
