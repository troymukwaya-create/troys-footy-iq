import React from 'react';

const Out = ({ href, children }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline', textUnderlineOffset: 2 }}>{children}</a>
);

/** 18+, "not advice" and the data credits, at the foot of every view. `children`: links to our own pages. */
export function ComplianceFooter({ children }) {
  return (
    <footer style={{ padding: '28px 20px calc(28px + env(safe-area-inset-bottom))', textAlign: 'center', fontSize: 12, lineHeight: 1.7, color: 'var(--text-tertiary)' }}>
      <p>We don't take bets. Everything here is information, not advice. 18+, please gamble responsibly: <Out href="https://www.begambleaware.org">BeGambleAware.org</Out></p>
      <p>Football data provided by the <Out href="https://www.football-data.org">Football-Data.org</Out> API. Past results and odds from <Out href="https://www.football-data.co.uk">Football-Data.co.uk</Out>.</p>
      {children}
    </footer>
  );
}
