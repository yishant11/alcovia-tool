# Alcovia assistant tools

Node.js service for the eight scoped assistant tools, plus an optional React console for exercising them. The service uses only Node built-ins.

Deployment setup for Vercel and Render is in [DEPLOYMENT.md](DEPLOYMENT.md).

![Alcovia tool console](docs/screenshots/tool-console.png)

## Run

```sh
npm start
```

The API listens on `http://localhost:3001`. Run the suite with `npm test`. To use the React console, open a second terminal and run `npm install --prefix frontend` once, then `npm run dev:frontend`; visit `http://localhost:5173` while the API is running. The console forwards requests to the API and includes a reset control.

## Data notes and decisions

- The linked parent, student, and coach records agree. `meta.json` sets the clock to 21 Dec 2026 in Asia/Kolkata; no system clock is used.
- The source has one exact duplicate session, a stale `scheduled` status on a session whose date has passed, mixed `YYYY-MM-DD` and `DD/MM/YYYY` progress dates, and one lower-case student ID in a progress row. Exact duplicate sessions are collapsed; elapsed sessions are treated as past; unambiguous dates and IDs are normalized for matching and output.
- Two FAQ questions conflict. Search keeps the latest `updated_at` version, so rescheduling follows the current 12-hour notice and three-per-month guidance. Internal FAQs are visible only to coaches.
- Session responses expose family-safe summaries, never internal notes. All reads and actions check the caller’s relationship to the requested student. Actions append to root `actions_log.jsonl`; session changes replay after restart. `POST /reset` reloads the original JSON and clears that log.
- Rescheduling also requires a future time, avoids the 30 Dec–3 Jan winter break and overlapping scheduled sessions. These conservative checks prevent the tool from silently moving a family into a known unavailable or conflicting slot. FAQ search returns no results when it cannot find a supported answer.

## Endpoints

- `GET /tools` describes the tools and their argument schemas.
- `POST /tools/<tool_name>` accepts `{ "caller_id", "role", "args" }` and returns the assignment’s `{ "ok", "data" }` or `{ "ok", "error" }` envelope.
- `POST /reset` restores the initial dataset and clears recorded actions.
