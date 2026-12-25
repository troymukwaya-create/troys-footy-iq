import React, { useState } from 'react';
import { useAuth } from '../hooks/useAuth.js';
import { GoogleSignIn } from './GoogleSignIn.jsx';
import { Dialog } from './ui/Dialog.jsx';

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PROBLEM = {
  invalid: 'Please check the email address.',
  failed: "We couldn't send the email. Please try again in a few minutes.",
};
const text = { fontSize: 14, color: 'var(--text-secondary)', lineHeight: 1.6 };

export function AuthModal() {
  const { authOpen, closeAuth, requestLink, methods } = useAuth();
  const [email, setEmail] = useState('');
  const [state, setState] = useState('idle'); // idle | loading | sent | invalid | failed

  if (!authOpen) return null;

  const submit = async (e) => {
    e.preventDefault();
    const address = email.trim().toLowerCase();
    if (!EMAIL_RE.test(address)) return setState('invalid');
    setState('loading');
    setState(await requestLink(address) ? 'sent' : 'failed');
  };
  const close = () => { setState('idle'); setEmail(''); closeAuth(); };

  if (state === 'sent') {
    return (
      <Dialog title="Check your email" onClose={close} maxWidth={400}>
        <p style={text}>We sent a sign-in link to <b style={{ color: 'var(--text-primary)' }}>{email}</b>. It works for 30 minutes.</p>
        <button type="button" className="btn btn-ghost" onClick={close} style={{ width: '100%', marginTop: 20 }}>Done</button>
      </Dialog>
    );
  }

  return (
    <Dialog title="Sign in" onClose={close} maxWidth={400}>
      <p style={{ ...text, marginBottom: 18 }}>An account keeps your saved slips. There is no password to remember.</p>
      {methods.google && <GoogleSignIn />}
      {methods.email && (
        <form onSubmit={submit} noValidate style={{ marginTop: methods.google ? 18 : 0 }}>
          <label htmlFor="auth-email" style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Email</label>
          <input id="auth-email" type="email" autoComplete="email" autoFocus value={email} placeholder="you@example.com"
            aria-invalid={state === 'invalid'} aria-describedby={PROBLEM[state] ? 'auth-problem' : undefined}
            onChange={(e) => { setEmail(e.target.value); setState('idle'); }}
            style={{ width: '100%', padding: '12px 14px', borderRadius: 10, fontSize: 16, background: 'var(--bg-raised)', border: `1px solid ${PROBLEM[state] ? 'var(--danger)' : 'var(--border-default)'}`, color: 'var(--text-primary)' }} />
          {PROBLEM[state] && <p id="auth-problem" role="alert" style={{ fontSize: 13, color: 'var(--danger)', marginTop: 8 }}>{PROBLEM[state]}</p>}
          <button type="submit" className="btn" disabled={state === 'loading'} style={{ width: '100%', marginTop: 12 }}>
            {state === 'loading' ? 'Sending' : 'Email me a sign-in link'}
          </button>
        </form>
      )}
    </Dialog>
  );
}
