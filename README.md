# Oddyessa

Football predictions for eight European leagues, live at [oddyessa.com](https://oddyessa.com). The site works out the chances for every match, records them before kickoff and grades them after the final whistle.

## How it works

- `backend/jobs/leagueSync.js` fetches fixtures, scores, tables and odds. It also records the predictions and grades finished matches. Vercel calls it through `/api/sync` every half hour from 08:00 UTC to midnight (`schedules` in `vercel.json`).
- `backend/engine/clubModel.js` makes the predictions. It rates teams on the closing odds of their past matches, then blends that with the odds for the coming match. `backend/scripts/backtest-club.mjs` tests it on past seasons and, with `--write`, saves the numbers the site shows.
- [ledger.csv](https://oddyessa.com/api/results/ledger.csv) lists every recorded prediction. `.github/workflows/ledger-backup.yml` copies it to the `ledger` branch every morning.

The site runs on free plans from Vercel and Neon (Postgres). Fixtures and scores come from [football-data.org](https://www.football-data.org), past results and odds from [football-data.co.uk](https://www.football-data.co.uk).

## Run it on your computer

1. Start Postgres: `docker-compose up -d`
2. Create `backend/.env` with `DATABASE_URL` and `FOOTBALLDATA_TOKEN` (a free key from football-data.org).
3. Start the backend: `cd backend && npm install && npm run dev`
4. Open http://localhost:3001/api/sync four times, a minute apart, to fill the database.
5. Start the site in a second terminal: `cd frontend && npm install && VITE_API_URL=/api npm run dev`

## Tests

```bash
(cd backend && npm test && node --test tests/*.test.js)
(cd frontend && node --test tests/*.test.mjs)
```

`leagueSync.test.js` needs `TEST_DATABASE_URL`, an empty Postgres database that the test wipes. Without it the test is skipped.
