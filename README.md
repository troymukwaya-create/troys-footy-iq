# Oddyessa

Football predictions for eight European leagues, live at [oddyessa.com](https://oddyessa.com). The site works out the chances for every match, records them before kickoff and grades them after the final whistle.

## How it works

- `backend/jobs/leagueSync.js` fetches fixtures, scores, tables, match statistics and odds. It also records the predictions and grades finished matches. Vercel calls it through `/api/sync` every half hour from 08:00 UTC to midnight (`schedules` in `vercel.json`).
- `backend/engine/clubModel.js` makes the predictions. It rates teams on the closing odds of their past matches, then adjusts for the twelve factors in `clubFactors.js`, such as chances created and days of rest. Once a match has bookmakers' odds, it starts from those and corrects what they tend to get wrong.
- `backend/engine/reasoning.js` writes the explanation on each match page. After the match, `clubReview.js` explains the result and shows what the engine changed because of it.
- `backend/scripts/backtest-club.mjs` tests the model on past seasons. With `--write` it saves the weights the model uses (`config/clubFactors.json`) and the numbers the site shows (`config/clubBacktest.json`).
- [ledger.csv](https://oddyessa.com/api/results/ledger.csv) lists every recorded prediction. `.github/workflows/ledger-backup.yml` copies it to the `ledger` branch every morning.

The site runs on free plans from Vercel and Neon (Postgres). Fixtures and scores come from [football-data.org](https://www.football-data.org). Past results, match statistics and odds come from [football-data.co.uk](https://www.football-data.co.uk). With a free key from [Bzzoiro Sports Data](https://sports.bzzoiro.com) in `BSD_API_KEY`, the site keeps reading the odds until kickoff, lists injured and suspended players, and shows the real minute, statistics and events of matches in play. Without a key, it uses the odds from the files and estimates the minute from the kickoff time.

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
