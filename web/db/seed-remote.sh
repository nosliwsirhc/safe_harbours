#!/usr/bin/env bash
#
# Load the table definitions and the seed content (page sections + resource
# articles) into a D1 database.
#
# The public pages read all their copy from D1, so a new database renders blank
# pages until this has run once.
#
# THIS DELETES CONTENT. Use it on a new database, or when you mean to reset
# content to the seed set:
#   - Each page's seed file first deletes ALL of that page's sections, drafts
#     and published alike, then inserts the seed set.
#   - seed-articles.sql first deletes ALL articles, then inserts the seed set.
#   - Only content-schema.sql is harmless to repeat (CREATE TABLE IF NOT EXISTS).
#
# You must say which database. There is no default:
#   db/seed-remote.sh --local    # the local development database
#   db/seed-remote.sh --remote   # the deployed database on Cloudflare
#
set -euo pipefail
cd "$(dirname "$0")/.."

DB="safeharbours-jobs"          # D1 database name (binding: DB) — see wrangler.jsonc
TARGET="${1:-}"                 # --local or --remote; required

case "$TARGET" in
  --remote) echo "Seeding the REMOTE (deployed) D1: $DB — this deletes the content it holds" ;;
  --local)  echo "Seeding LOCAL dev D1: $DB" ;;
  *) echo "Say which database: db/seed-remote.sh --local | --remote (this deletes content; there is no default)" >&2; exit 1 ;;
esac

run() { npx wrangler d1 execute "$DB" "$TARGET" --file "$1"; }

echo "==> schema (content-schema.sql)"
run db/content-schema.sql

for f in db/seed-*.sql; do
  echo "==> ${f}"
  run "$f"
done

echo "Done. ${TARGET#--} D1 seeded with page content + articles."
