import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import OrbitMark from './OrbitMark.jsx';

export function TopNav({ onGoHome }) {
  return (
    <nav className="top-nav" aria-label="Main">
      <button type="button" onClick={onGoHome} aria-label="Oddyessa, home" style={{ display: 'flex', alignItems: 'center', gap: 9, minHeight: 40 }}>
        <OrbitMark size={26} boxed />
        <span className="font-display" style={{ fontSize: 15, fontWeight: 700 }}>
          <span style={{ color: 'var(--accent)' }}>Odd</span>yessa
        </span>
      </button>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Link to="/how-it-works" className="nav-link">How it works</Link>
        <Account />
      </div>
    </nav>
  );
}

function Account() {
  const { user, methods, openAuth, openSlips, logout } = useAuth();
  const [open, setOpen] = useState(false);

  // Sign-in shows only where the server has a way to do it.
  if (!user) return methods.email || methods.google ? <button type="button" className="btn btn-ghost" onClick={openAuth}>Sign in</button> : null;

  const pick = (action) => () => { setOpen(false); action(); };
  return (
    <div style={{ position: 'relative' }} onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-label="Your account" aria-expanded={open}
        style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--accent-muted)', border: '1px solid rgba(192,57,43,0.4)', color: '#fff', fontWeight: 700, fontSize: 14 }}>
        {(user.email?.[0] || 'U').toUpperCase()}
      </button>
      {open && (
        <>
          <div onClick={() => setOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 40 }} />
          <div style={{ position: 'absolute', right: 0, top: 46, zIndex: 50, width: 220, background: 'var(--bg-raised)', border: '1px solid var(--border-default)', borderRadius: 12, padding: 8, boxShadow: '0 12px 40px rgba(0,0,0,0.5)' }}>
            <div style={{ fontSize: 12, color: 'var(--text-tertiary)', padding: '6px 10px 8px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user.email}</div>
            <button type="button" className="nav-link" style={{ width: '100%' }} onClick={pick(openSlips)}>Saved slips</button>
            <button type="button" className="nav-link" style={{ width: '100%' }} onClick={pick(logout)}>Sign out</button>
          </div>
        </>
      )}
    </div>
  );
}
