import React from 'react';
import { usePerformance, betterThanGuess } from '../hooks/useQueries.js';

/** One line above everything: how the predictions are doing. Opens the full record. */
export function LedgerStrip({ onJumpToReceipts }) {
  const { data } = usePerformance();
  const graded = Number(data?.overall?.total_predictions || 0);
  const test = data?.backtest;
  const ahead = betterThanGuess(data?.overall?.avg_brier);
  const parts = graded > 0
    ? [`${graded.toLocaleString('en-GB')} predictions graded`, `${Math.round(data.overall.accuracy)}% called right`, `${Math.abs(ahead).toFixed(0)}% ${ahead < 0 ? 'worse' : 'better'} than a guess`]
    : data ? [data.open > 0 && `${data.open} predictions on the record`, test && `tested on ${test.matches.toLocaleString('en-GB')} past matches`].filter(Boolean) : [];
  return (
    <button type="button" className="record-strip" onClick={onJumpToReceipts}>
      {parts.length ? parts.map((p) => <span key={p}>{p}</span>) : <span>Every prediction recorded before kickoff</span>}
    </button>
  );
}
