import React, { useState } from 'react';
import { Share2, Check } from 'lucide-react';
import { chances } from './fixture/oddData.js';

// "Share this call" — distribution is the bottleneck, and a shared link is
// the channel. Builds a plain-text summary of the model's call + the deep
// link (?match=<id>), then native-shares on mobile or copies to clipboard.
export function ShareCallButton({ fixture, prob }) {
  const [copied, setCopied] = useState(false);
  if (!fixture?.id) return null;

  const home = fixture?.homeTeam?.name || 'Home';
  const away = fixture?.awayTeam?.name || 'Away';
  const url = `${window.location.origin}/?match=${encodeURIComponent(fixture.id)}`;

  const buildText = () => {
    if (prob?.probabilities?.home != null) {
      const p = chances(prob.probabilities);
      return `${home} v ${away}: ${home} ${p.home}%, draw ${p.draw}%, ${away} ${p.away}%. Oddyessa's prediction, graded in public after the match. ${url}`;
    }
    return `${home} v ${away} on Oddyessa: ${url}`;
  };

  const share = async () => {
    const text = buildText();
    try {
      if (navigator.share) {
        await navigator.share({ title: `${home} v ${away}`, text, url });
        return;
      }
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { /* user dismissed the share sheet — not an error */ }
  };

  return (
    <button
      onClick={share}
      aria-label="Share this match"
      style={{
        display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0,
        padding: '0 12px', height: 34, borderRadius: 10, cursor: 'pointer',
        border: '1px solid var(--border-subtle)', background: 'var(--bg-surface)',
        color: copied ? 'var(--success)' : 'var(--text-secondary)', fontSize: 11.5, fontWeight: 600,
      }}
    >
      {copied ? <Check size={14} /> : <Share2 size={14} />}
      {copied ? 'Copied' : 'Share'}
    </button>
  );
}
