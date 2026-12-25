import React, { useRef } from 'react';

const SIZE = 64;
export const CREST_SHARE = 0.6; // the badge fills this much of the canvas; the rest is room for the blur to fade out

// Shrinking to 16px and growing back in steps is a smooth blur in every browser.
function soften(img) {
  let from = img;
  for (const size of [32, 16, 32, SIZE]) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    const { naturalWidth: w, naturalHeight: h } = img;
    const k = from === img ? (size * CREST_SHARE) / Math.max(w, h) : 0;
    if (k) ctx.drawImage(img, (size - w * k) / 2, (size - h * k) / 2, w * k, h * k);
    else ctx.drawImage(from, 0, 0, size, size);
    from = canvas;
  }
  return from;
}

/**
 * A club badge blurred into a soft patch of colour. The blur is drawn once on a tiny canvas that
 * CSS stretches, because `filter: blur()` at full phone resolution made long lists stutter.
 */
export default function SoftBadge({ src, style }) {
  const canvas = useRef(null);
  const paint = (e) => {
    if (!canvas.current) return; // the page was left before the badge arrived
    const ctx = canvas.current.getContext('2d');
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.drawImage(soften(e.currentTarget), 0, 0);
  };
  return (
    <>
      <img src={src} alt="" loading="lazy" onLoad={paint} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0 }} />
      <canvas ref={canvas} width={SIZE} height={SIZE} aria-hidden="true" style={style} />
    </>
  );
}
