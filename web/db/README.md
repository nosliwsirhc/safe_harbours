# CMS content & database (D1)

The site's editable content lives in **Cloudflare D1** — the same database the
careers board uses (binding `DB`, database `safeharbours-jobs`). The public
pages **read** these tables during SSR; only the `/admin` routes **write** them.

## Tables

| Table            | What it holds                                                        | Defined in |
| ---------------- | -------------------------------------------------------------------- | ---------- |
| `content_blocks` | Every fixed page's copy, as ordered typed sections. Keyed by `(page, slot)`. | `content-schema.sql` |
| `articles`       | Resource articles. One row per `(slug, state)`.                      | `content-schema.sql` |
| `settings`       | Site-wide key/values (tag ids, pixels, form conversions).            | `content-schema.sql` |
| `pages`          | Campaign pages. One row per `(slug, state)`.                         | `content-schema.sql`, `pages-schema.sql` |
| `redirects`      | Old address → new address.                                           | `content-schema.sql`, `redirects-schema.sql` |

(`pages` and `redirects` are defined in two files; both use `CREATE TABLE IF NOT
EXISTS`, so applying either is safe. The job board's `postings` table belongs to
`../../jobs-sync/schema.sql`.)

**Draft / published model:** each block and each article exists as a
`published` row (live) and optionally a `draft` row (in-progress edit in the
admin). Publishing copies the draft over the published row. The public site
only ever reads `state='published'`.

## ⚠️ A fresh database renders blank pages

All page copy is in D1, not in the code. **A new environment has no content
until it is seeded** — every page would render empty. Seeding is a required
launch step, not an optional one.

## Seeding

```sh
db/seed-remote.sh            # seed the REMOTE (production) D1
db/seed-remote.sh --local    # seed the local dev D1
```

The script applies `content-schema.sql` (creates tables) then every
`db/seed-*.sql` in turn. The seed files hold the copy captured from the
WordPress site in 2026 and are **edited by hand**; the scripts that first
generated them were removed in December 2026.

**Re-running it deletes editors' work.** Use it on a fresh database, or when you
mean to reset content to the seed set:

- The schema uses `CREATE TABLE IF NOT EXISTS` / `INSERT OR IGNORE`, so that part
  is harmless.
- Each **page** seed deletes all of its own page's rows, drafts and published
  alike (`DELETE FROM content_blocks WHERE page='…'`), before inserting.
- `seed-articles.sql` does `DELETE FROM articles` before inserting.

Without a flag the script targets the **remote** database. Pass `--local` for
local development.

## Seed coverage

| Seed file            | Page(s)                              |
| -------------------- | ------------------------------------ |
| `seed-home.sql`      | Home (`/`)                           |
| `seed-our-story.sql` | Our Story                            |
| `seed-about.sql`     | About Fostering                      |
| `seed-become.sql`    | Become a Foster Parent               |
| `seed-impact.sql`    | Our Impact                           |
| `seed-program.sql`   | Program Description                  |
| `seed-complaints.sql`| Complaints Process                   |
| `seed-book.sql`      | Book an Appointment                  |
| `seed-contact.sql`   | Contact Us                           |
| `seed-thank-you.sql` | Thank You (fostering)                |
| `seed-textpages.sql` | Privacy Policy + Terms & Conditions  |
| `seed-articles.sql`  | All resource articles                |

## Go-live checklist

1. `db/seed-remote.sh` against the production D1 (creates tables + seeds copy).
2. Spot-check each page on the deployed Worker — they should match the
   captured site, not render blank.
3. Resource articles appear on `/resources` and individual `/resources/<slug>`.
