// ─── PRIVACY ────────────────────────────────────────────────────────
// What the site saves about visitors, and who else sees something of a visit.
// It describes backend/routes/track.js and slipShare.js, lib/analytics.js and the
// hosts our pages load from. When one of those changes, change the text and its date.

import React, { useLayoutEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { TopNav } from '../components/TopNav.jsx';
import { ComplianceFooter } from '../components/ComplianceFooter.jsx';

export default function Privacy() {
  const navigate = useNavigate();
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    const before = document.title;
    document.title = 'Privacy · Oddyessa';
    return () => { document.title = before; };
  }, []);

  return (
    <>
      <div className="app-header"><TopNav onGoHome={() => navigate('/')} /></div>
      <main className="reading">
        <h1>Privacy</h1>
        <p>Oddyessa has no accounts, ads or cookies, but we do count visits. This page lists what we save and which other companies see something of your visit.</p>

        <h2>What we save about a visit</h2>
        <p>For every page you open, we save:</p>
        <ul>
          <li>which page it was, and when you opened it</li>
          <li>the page that sent you here, if your browser tells us</li>
          <li>your country</li>
          <li>whether you use a phone, a tablet or a computer, and which browser and operating system</li>
          <li>a random id that your browser keeps for us, so we can tell new visitors from returning ones, and a second id for this visit only</li>
        </ul>
        <p>We save the same details when you add a pick to your slip, share a slip or open a shared one.</p>
        <p>We don't save your name or your IP address. We use the visits to see how many people come and what they open. We don't sell them or use them for ads.</p>

        <h2>If you share a slip</h2>
        <p>When you press "Share or copy the slip", we save its picks and odds together with your random id. Anyone who gets the link can see the picks. Our server also remembers your IP address for a short time, so that nobody can flood us with slips. The address never goes into our database.</p>

        <h2>What your browser keeps</h2>
        <p>Your browser stores the random id, the latest list of matches (the site opens faster that way), the bookmaker you chose and a note that you've seen the welcome page. Clearing the data of oddyessa.com in your browser removes all of it. You then get a new id, and we can no longer tell that the earlier visits were yours.</p>

        <h2>Other companies</h2>
        <ul>
          <li>Vercel runs the site, so it sees your IP address, as any web host does. It also counts visits for us without cookies: the page, the page that sent you here, your device and browser, and roughly where you are, down to the city.</li>
          <li>Neon runs the database with our visits and shared slips.</li>
          <li>Google supplies the fonts and Football-Data.org the club badges. Your browser gets them straight from there, so both see your IP address.</li>
        </ul>
        <p>Vercel and Neon are American companies, and our server is in the United States.</p>

        <h2>How long we keep it</h2>
        <p>We don't delete visits or shared slips automatically yet. They stay in our database.</p>

        <h2>Email addresses from before</h2>
        <p>Until 25 December 2026 you could leave your email address here, to sign in or to get a daily email. We've switched both off, but an address you left may still be in our database.</p>

        <p className="changed">Last changed on 27 December 2026</p>
      </main>
      <ComplianceFooter />
    </>
  );
}
