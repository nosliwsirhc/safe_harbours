# Safe Harbours website: rules for coding agents

The machine-wide rules in `~/.agents/AGENTS.md` apply. These are the ones specific
to this repository.

## What this is

- A rebuild of www.safeharbours.ca. **It is not live.** The live site is WordPress
  on WP Engine and is the source of truth for content until a cutover the owner
  approves. Do not describe this site as live in docs or comments.
- The repository is **public**. Keep staff names and email addresses, webhook
  addresses and anything secret out of code, docs, commits, issues and pull requests.

## Parts

| Part | Owns | May use |
|---|---|---|
| `web/` | The public pages, the editing console (`/admin`), the form endpoints. Database tables `content_blocks`, `articles`, `pages`, `redirects`, `settings`; the `MEDIA` storage bucket. | Reads `postings` for the careers board. Never writes it. |
| `jobs-sync/` | The `postings` and `sync_meta` tables, filled from SharePoint. | Nothing in `web/`. |

Both share one D1 database (`safeharbours-jobs`). There is one program per folder;
do not add another service without the owner's word.

Inside `web/src`: `pages/` reads the request and answers; `lib/` holds the business
steps and the queries; `components/` and `layouts/` draw. `lib/` never imports
from `pages/` or `components/`.

## Rules

- **Never push to `main`.** A push deploys (when deploys are on). Work on a branch
  cut from `origin/main`, open one pull request, and merge only on the owner's word.
- **This is not a release-batch project.** There is no `candidate` branch. Build
  once at the end of the work, through `~/.agents/bin/heavy-run`.
- **Database structure changes need the owner's sign-off first** (new or changed
  table, column or index). Table definitions live in `web/db/*-schema.sql` and
  `jobs-sync/schema.sql` and are applied by hand, never by a deploy.
- **Section types live in one list**, `web/src/lib/blocks.ts`. To add or change one,
  edit the list, its component, and its line in `components/BlockRenderer.astro`.
  Do not describe section types anywhere else. See `docs/cms.md`.
- **A read that feeds a save, a publish or an editor must report failure**
  (`getBlocksStrict`, `getPageStrict`, `getArticleStrict`). Only public pages use
  the lenient reads that return "nothing" on error.
- **Run `npm test` in `web/`** before a pull request. `lib/composer.test.ts` runs
  the real editor script; if you change `public/assets/composer.js` or
  `lib/blocks.ts`, it must still pass.
- **Check pages in a browser** with T3's preview tools when a change can affect
  how a page looks or how the editor behaves. A headless browser started from the
  shell cannot load local pages on this workstation.
- `astro dev` and `astro preview` keep running in the background when started
  without a terminal. Stop them with `npx astro dev stop` / `npx astro preview stop`.
- The page look comes from the WordPress theme's CSS and JS under
  `web/public/assets/theme`. Body classes and class names in components are
  load-bearing: measure before and after when you touch them.
