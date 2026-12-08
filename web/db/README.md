# CMS content & database (D1)

The site's editable content lives in **Cloudflare D1** (binding `DB`, database
`safeharbours-jobs`; the name dates from a retired job board). The public
pages **read** these tables on each render; only the editing console (`/admin` and
its `/api/admin/*` endpoints) **writes** them.

## Tables

| Table            | What it holds                                                        | Defined in |
| ---------------- | -------------------------------------------------------------------- | ---------- |
| `content_blocks` | Every fixed page's copy, as ordered typed sections. Looked up by `(page, slot, state)`. | `content-schema.sql` |
| `articles`       | Resource articles. One row per `(slug, state)`.                      | `content-schema.sql` |
| `settings`       | Site-wide key/values (tag ids, pixels, form conversions).            | `content-schema.sql` |
| `pages`          | Campaign pages. One row per `(slug, state)`.                         | `content-schema.sql`, `pages-schema.sql` |
| `redirects`      | Old address → new address.                                           | `content-schema.sql`, `redirects-schema.sql` |

(`pages` and `redirects` are defined in two files; both use `CREATE TABLE IF NOT
EXISTS`, so applying either is safe. A deployed database may also still hold
`postings` and `sync_meta`, left by the retired SharePoint job sync. Nothing
reads them. Dropping them is a structure change and needs the owner's sign-off.)

**Draft / published model:** each section, article and campaign page exists as a
`published` row (live) and optionally a `draft` row (in-progress edit in the
admin). Publishing copies the draft over the published row. The public site
only ever reads `state='published'`.

## ⚠️ A fresh database renders blank pages

All page copy is in D1, not in the code. **A new environment has no content
until it is seeded** — every page would render empty. Seeding is a required
launch step, not an optional one.

## Seeding

```sh
db/seed-remote.sh --local    # the local development database
db/seed-remote.sh --remote   # the deployed database on Cloudflare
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
  alike (`DELETE FROM content_blocks WHERE page='…'`; the Our Impact seed limits
  itself to that page's `main` slot), before inserting.
- `seed-articles.sql` does `DELETE FROM articles` before inserting.

The script has no default: it stops unless you pass `--local` or `--remote`.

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

## Going live

Not yet. The seed files hold a copy captured in June 2026, and the WordPress
site has moved on since (more articles, edited pages). Do not seed a database
that will serve visitors from this capture; the content is to be re-imported
from WordPress as part of the cutover plan, on the owner's word.
