// ─── LOCAL SERVER ───────────────────────────────────────────────────
// For development. In production Vercel runs app.js itself (api/index.mjs) and
// its schedule calls /api/sync; here a timer does that job.

import app, { ensureReady } from './app.js';
import { syncLeagues } from './jobs/leagueSync.js';

const port = process.env.PORT || 3001;
app.listen(port, () => console.log(`  Oddyessa backend: http://localhost:${port}`));

await ensureReady();
const sync = () => syncLeagues().catch(err => console.error('[SYNC]', err.message));
sync();
setInterval(sync, 30 * 60 * 1000);
