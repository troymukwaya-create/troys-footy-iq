import React from 'react';
import { GlassKickoff, GlassPitch, GlassEdge } from './GlassTabIcons.jsx';

const TABS = [['home', GlassKickoff, 'Home'], ['leagues', GlassPitch, 'Leagues'], ['ai', GlassEdge, 'Odds']];

/** Bottom bar on phones and tablets. Desktop shows all three columns at once. */
export function MobileNav({ activeTab, onTabChange }) {
  return (
    <nav className="mobile-nav" aria-label="Sections">
      {TABS.map(([id, Icon, label]) => (
        <button key={id} type="button" onClick={() => onTabChange(id)} aria-current={activeTab === id ? 'page' : undefined}>
          <Icon size={22} active={activeTab === id} aria-hidden="true" />
          {label}
        </button>
      ))}
    </nav>
  );
}
