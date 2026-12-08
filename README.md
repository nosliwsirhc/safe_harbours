# Safe Harbours

A rebuild of the website for **Safe Harbours Family Treatment Homes**, an Ontario
treatment foster care agency, as an [Astro 7](https://astro.build) app for
Cloudflare Workers.

**This site is not live** (as of December 2026). https://www.safeharbours.ca is still served by the
original WordPress site (on WP Engine), which remains the source of truth for
content. This repository holds a copy captured in June 2026 plus an editing
console; the remaining WordPress functionality is being moved over before any
cutover.

## What is in here

| Folder | What it is |
|---|---|
| [`web/`](./web) | The site: public pages rendered on demand from a database (Cloudflare D1), an editing console at `/admin`, and the contact and newsletter endpoints. |
| [`jobs-sync/`](./jobs-sync) | A small separate Worker that copies job postings from SharePoint into the same database for the careers board. |
| [`docs/`](./docs) | Guides and plans (below). |

## Documentation

- **[`web/README.md`](./web/README.md)** — how the site is put together. Start here.
- **[`docs/cms.md`](./docs/cms.md)** — the editing console: storage, the list of section types, how saving and publishing work.
- **[`docs/marketing-guide.md`](./docs/marketing-guide.md)** — the plain-language guide for people who edit the site.
- **[`docs/plans/`](./docs/plans)** — design records with the owner's decisions.
- **[`docs/archive/`](./docs/archive)** — finished or abandoned plans, kept for history. Not current.
- **[`AGENTS.md`](./AGENTS.md)** — working rules for coding agents in this repository.

## Quick start

```bash
cd web
npm ci --ignore-scripts
cp .dev.vars.example .dev.vars      # set ADMIN_TOKEN to anything for local sign-in
db/seed-remote.sh --local           # table definitions + sample content, local database only
npm run dev                         # http://localhost:4321  (admin at /admin)
npm test                            # unit tests
```

`web/db/README.md` explains the seed script. Without the seed step the pages render
without their content.

## Deploys

A push to `main` that changes `web/` runs `.github/workflows/deploy.yml`, and one
that changes `jobs-sync/` runs `deploy-jobs-sync.yml`. Each builds and runs
`wrangler deploy`. **Deploys are
off as of December 2026:** the `CLOUDFLARE_API_TOKEN` secret in GitHub is no longer valid,
so those runs fail at sign-in. Nothing reaches Cloudflare until it is replaced.
