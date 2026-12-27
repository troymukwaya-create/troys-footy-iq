// ─── ADMIN: the login, the frame around the pages, and their addresses ─
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigationType } from 'react-router-dom';
import { Activity, ExternalLink, Eye, EyeOff, LayoutDashboard, LogOut, Target, Users } from 'lucide-react';
import { adminLogin, clearToken, getToken, reasonOf } from '../api/adminClient.js';
import OrbitMark from '../components/OrbitMark.jsx';
import Overview from './admin/Overview.jsx';
import Visitors from './admin/Visitors.jsx';
import Visitor from './admin/Visitor.jsx';
import Predictions from './admin/Predictions.jsx';
import System from './admin/System.jsx';
import '../components/admin/admin.css';

const PAGES = [
  ['/admin', <LayoutDashboard size={21} aria-hidden />, 'Overview'], ['/admin/visitors', <Users size={21} aria-hidden />, 'Visitors'],
  ['/admin/predictions', <Target size={21} aria-hidden />, 'Predictions'], ['/admin/system', <Activity size={21} aria-hidden />, 'System'],
];

const Brand = () => (
  <span className="ad-brand font-display">
    <OrbitMark size={26} boxed />
    <span><span style={{ color: 'var(--accent)' }}>Odd</span>yessa</span>
    <small>Admin</small>
  </span>
);

function Login({ expired, onDone }) {
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [error, setError] = useState(expired ? 'Your login has expired. Please log in again.' : '');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try { await adminLogin(password); onDone(); } catch (err) { setError(reasonOf(err)); setBusy(false); }
  };
  return (
    <main className="ad ad-login">
      <form className="card" onSubmit={submit}>
        <Brand />
        <h1>Log in</h1>
        <input type="text" name="username" autoComplete="username" value="admin" readOnly hidden /> {/* so password managers file it under a name */}
        <label htmlFor="password">Password</label>
        <div className="password">
          <input id="password" className="field" type={shown ? 'text' : 'password'} autoComplete="current-password" autoFocus required
            value={password} onChange={(e) => setPassword(e.target.value)} aria-describedby="login-error" aria-invalid={!!error} />
          <button type="button" className="icon-btn" onClick={() => setShown(!shown)} aria-label={shown ? 'Hide the password' : 'Show the password'}>{shown ? <EyeOff size={18} /> : <Eye size={18} />}</button>
        </div>
        <p id="login-error" role="alert" className={error ? 'error' : ''}>{error}</p>
        <button type="submit" className="btn" disabled={busy}>{busy ? 'Checking…' : 'Log in'}</button>
      </form>
      <Link to="/" className="nav-link">Back to the site</Link>
    </main>
  );
}

const tabs = () => PAGES.map(([to, icon, label]) => <NavLink key={to} to={to} end={to === '/admin'}>{icon}{label}</NavLink>);

function Frame({ onLogout }) {
  const { pathname } = useLocation(), how = useNavigationType();
  // Every page starts at the top. Going back returns to where the last click was.
  const scrolls = useRef({});
  useLayoutEffect(() => {
    window.scrollTo({ top: how === 'POP' ? scrolls.current[pathname] || 0 : 0, behavior: 'instant' });
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="ad" onClickCapture={() => { scrolls.current[pathname] = window.scrollY; }}>
      <header className="ad-top">
        <div>
          <Link to="/admin" aria-label="Oddyessa admin, overview"><Brand /></Link>
          <nav className="ad-tabs" aria-label="Admin pages">{tabs()}</nav>
          <div className="end">
            <Link to="/" className="nav-link" aria-label="Open the site"><ExternalLink size={16} aria-hidden /><span className="name-long">Open the site</span></Link>
            <button type="button" className="nav-link" onClick={onLogout} aria-label="Log out"><LogOut size={16} aria-hidden /><span className="name-long">Log out</span></button>
          </div>
        </div>
      </header>
      <main className="ad-main">
        <Routes>
          <Route index element={<Overview />} />
          <Route path="visitors" element={<Visitors />} />
          <Route path="visitors/:id" element={<Visitor />} />
          <Route path="predictions" element={<Predictions />} />
          <Route path="system" element={<System />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes>
      </main>
      <nav className="mobile-nav" aria-label="Admin pages">{tabs()}</nav>
    </div>
  );
}

export default function AdminDashboard() {
  const [login, setLogin] = useState(getToken() ? 'in' : 'out');
  useEffect(() => {
    const expired = () => setLogin('expired');
    window.addEventListener('fiq-admin-logout', expired);
    return () => window.removeEventListener('fiq-admin-logout', expired);
  }, []);
  if (login !== 'in') return <Login expired={login === 'expired'} onDone={() => setLogin('in')} />;
  return <Frame onLogout={() => { clearToken(); setLogin('out'); }} />;
}
