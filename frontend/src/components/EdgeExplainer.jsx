// ─── EDGE EXPLAINER ─────────────────────────────────────────────────
// How to read our chance against the bookmakers'. The site says this in
// AIInsightsPanel; this card is for the Claude Design library
// (.design-sync/ds-entry.jsx).

import React from 'react';
import { T } from './fixture/primitives.jsx';
import { GapBar, RailHead } from './fixture/edgeCards.jsx';

export function EdgeExplainer() {
  return (
    <div style={{ padding: 16 }}>
      <RailHead title="Us and the bookmakers">
        The bar is our chance, the white tick is the bookmakers' average. A gap means we disagree with them. Don't bet on it.
      </RailHead>
      <GapBar ours={58} market={49} color={T.accent} h={9} />
    </div>
  );
}

export default EdgeExplainer;
