# PR Dashboard

A single-screen personal dashboard for GitHub PRs across `communitiesuk/prsdb-webapp` and `communitiesuk/prsdb-infra`.

Live at **https://themann77.github.io/pr-dashboard/**

- Review ratio slider (reviewed ÷ raised, last 5 working days) — its position sets the split between "My PRs" and "Others' PRs".
- Status cards highlight PRs needing action and flag CI failures/pending runs.
- "Due to review" leaderboard shows working days since you last reviewed each person.

Design and status rules: [docs/superpowers/specs/2026-11-30-pr-dashboard-design.md](docs/superpowers/specs/2026-11-30-pr-dashboard-design.md).

## Token

On first load, paste a GitHub token — a [fine-grained token](https://github.com/settings/personal-access-tokens/new) with public-repository read-only access (or a classic token with no scopes). It's stored only in your browser's `localStorage`; the ⏻ button removes it.

## Configuration

Edit [`src/config.ts`](src/config.ts): repos, people categories (`team` / `dev` / `nonDev`), ignored users, leaderboard thresholds, refresh interval and column split clamp.

## Development

```powershell
npm install
$env:VITE_DEV_TOKEN = gh auth token   # optional: skip the token prompt in dev
npm run dev
npm test
```

Pushing to `main` runs tests, lint and build, then deploys to GitHub Pages.
