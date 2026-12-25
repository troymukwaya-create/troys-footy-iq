import React, { useEffect, useRef, useState } from 'react';
import { Share2, Copy, ImageDown, ExternalLink, Check, Link2 } from 'lucide-react';
import { getShareUrl, buildSlipText } from '../lib/slipCodec.js';
import { BOOKMAKERS, getPreferredBookmaker, setPreferredBookmaker, formatForBookmaker } from '../lib/bookmakers.js';
import { renderSlipReceipt } from '../lib/slipReceipt.js';
import { track } from '../lib/analytics.js';
import { Dialog } from './ui/Dialog.jsx';

const small = { fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.55 };
const copyText = (text) => navigator.clipboard.writeText(text).then(() => true, () => false);

/** Three ways to take a slip along: share it, save the picture, or copy it in a bookmaker's wording. */
export function TransferSheet({ open, onClose, legs, totals }) {
  return open && legs?.length ? <Sheet onClose={onClose} legs={legs} totals={totals} /> : null;
}

function Sheet({ onClose, legs, totals }) {
  const [share, setShare] = useState(null);     // { url, code, kind }
  const [receipt, setReceipt] = useState(null); // { blob, dataUrl }, or 'none' when it can't be drawn
  const [copied, setCopied] = useState(null);   // 'slip' | 'link' | 'book' | 'failed'
  const [book, setBook] = useState(() => getPreferredBookmaker());
  const timer = useRef(null);

  useEffect(() => {
    let gone = false;
    (async () => {
      const visitor = (() => { try { return localStorage.getItem('fiq_visitor'); } catch { return null; } })();
      const link = await getShareUrl(legs, { visitor });
      if (gone) return;
      setShare(link);
      const picture = await renderSlipReceipt(legs, totals, link?.url || window.location.origin).catch(() => 'none');
      if (!gone) setReceipt(picture);
    })();
    return () => { gone = true; clearTimeout(timer.current); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const picture = receipt !== 'none' && receipt;
  const slipText = buildSlipText(legs, totals, share?.url);

  const copy = async (text, which) => {
    const ok = await copyText(text);
    setCopied(ok ? which : 'failed');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), 2500);
    if (ok) track('share_clicked', { what: 'slip', method: which });
  };

  const shareSlip = async () => {
    if (!navigator.share) return copy(slipText, 'slip');
    track('share_clicked', { what: 'slip', method: 'native' });
    const file = picture && new File([picture.blob], 'oddyessa-slip.png', { type: 'image/png' });
    // No separate url field: some apps keep only the link and drop the picks.
    const data = { title: 'My Oddyessa slip', text: slipText };
    await navigator.share(file && navigator.canShare?.({ files: [file] }) ? { ...data, files: [file] } : data).catch(() => { /* closed by the visitor */ });
  };

  const label = (which, words, icon) => (copied === which ? <><Check size={15} /> Copied</> : <>{icon} {words}</>);

  return (
    <Dialog title="Share your slip" onClose={onClose}>
      <p style={small}>{legs.length} {legs.length === 1 ? 'pick' : 'picks'}, combined odds {totals.combinedOdds.toFixed(2)}.</p>

      {receipt !== 'none' && (
        <div style={{ display: 'flex', justifyContent: 'center', margin: '18px 0' }}>
          {picture
            ? <img src={picture.dataUrl} alt="Your slip as a printed receipt" style={{ width: 210, borderRadius: 8 }} />
            : <div className="skeleton" style={{ width: 210, height: 280, borderRadius: 8 }} />}
        </div>
      )}

      <div style={{ display: 'grid', gap: 8, marginTop: 14 }}>
        <button type="button" className="btn" onClick={shareSlip}><Share2 size={15} /> Share</button>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <button type="button" className="btn btn-ghost" onClick={() => copy(slipText, 'slip')}>{label('slip', 'Copy text', <Copy size={15} />)}</button>
          <button type="button" className="btn btn-ghost" disabled={!share?.url} onClick={() => copy(share.url, 'link')}>{label('link', 'Copy link', <Link2 size={15} />)}</button>
        </div>
        {picture && <a className="btn btn-ghost" href={picture.dataUrl} download="oddyessa-slip.png"><ImageDown size={15} /> Save the picture</a>}
      </div>
      <p style={{ ...small, marginTop: 10 }}>The link opens Oddyessa with these picks loaded.</p>

      <hr style={{ border: 0, borderTop: '1px solid var(--border-default)', margin: '20px 0 16px' }} />

      <label htmlFor="slip-book" style={{ display: 'block', fontSize: 14, fontWeight: 700, marginBottom: 8 }}>Copy it in your bookmaker's wording</label>
      <select id="slip-book" value={book?.id || ''} className="field"
        onChange={(e) => { setBook(BOOKMAKERS.find((b) => b.id === e.target.value)); setPreferredBookmaker(e.target.value); }}>
        <option value="" disabled>Choose a bookmaker</option>
        {BOOKMAKERS.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
      {book && (
        <>
          <pre style={{ margin: '10px 0', padding: 12, borderRadius: 10, background: 'var(--bg-raised)', border: '1px solid var(--border-default)', fontSize: 12, lineHeight: 1.6, color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)', whiteSpace: 'pre-wrap' }}>
            {formatForBookmaker(legs, totals, book)}
          </pre>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-ghost" style={{ flex: 1 }} onClick={() => copy(formatForBookmaker(legs, totals, book), 'book')}>{label('book', 'Copy', <Copy size={15} />)}</button>
            {book.url && <a className="btn btn-ghost" style={{ flex: 1 }} href={book.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} /> Open {book.name}</a>}
          </div>
        </>
      )}
      <p role="status" style={{ ...small, color: 'var(--danger)', marginTop: copied === 'failed' ? 10 : 0 }}>{copied === 'failed' ? "Your browser didn't let us copy. Select the text and copy it by hand." : ''}</p>
      <p style={{ ...small, color: 'var(--text-tertiary)', marginTop: 12 }}>
        Bookmakers don't accept slips from other sites, so you add the picks there yourself. We don't take bets. 18+, play responsibly.
      </p>
    </Dialog>
  );
}
