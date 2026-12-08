// Brings the resource articles over from the live WordPress site as drafts.
//
//   cd web
//   node import/wordpress.ts --out <file.sql>
//   npx wrangler d1 execute safeharbours-jobs --local --file=<file.sql>    # this machine
//   npx wrangler d1 execute safeharbours-jobs --remote --file=<file.sql>   # the deployed site (owner's word first)
//
// It reads the WordPress site's PUBLIC interface only (no sign-in), downloads
// each article's picture into public/assets/uploads/ if it is not there yet,
// and writes the SQL that creates or replaces each article's DRAFT. Nothing is
// published: an editor checks each article in /admin/articles and presses
// Publish. Run it again before go-live to pick up what was published since.
//
// See docs/plans/wordpress-migration.md and import/articles.ts.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { draftSql, toDrafts, uploadPlace, type WpPost } from './articles.ts';

const SITE = 'https://www.safeharbours.ca';
const HEADERS = { 'user-agent': 'Mozilla/5.0 (compatible; site-import)', accept: 'application/json' };
// The live site's robots file asks for a pause between requests.
const PAUSE_MS = 3000;

interface WpCategory { id: number; name: string }
interface WpMedia { id: number; source_url: string }
interface WpPostEmbedded extends WpPost { _embedded?: { 'wp:featuredmedia'?: WpMedia[] } }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${SITE}${path}`, { headers: HEADERS });
  if (!res.ok) throw new Error(`${path}: the WordPress site answered ${res.status}`);
  const data: unknown = await res.json();
  return data as T; // the shape WordPress documents; only the fields in the types are read
}

async function download(url: string, file: string): Promise<void> {
  const res = await fetch(url, { headers: { 'user-agent': HEADERS['user-agent'] } });
  if (!res.ok) throw new Error(`${url}: the WordPress site answered ${res.status}`);
  const type = res.headers.get('content-type') ?? '';
  if (!type.startsWith('image/')) throw new Error(`${url}: not a picture (${type})`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}

async function main(): Promise<void> {
  const outAt = process.argv.indexOf('--out');
  const out = outAt === -1 ? '' : (process.argv[outAt + 1] ?? '');
  if (!out) {
    console.error('Usage: node import/wordpress.ts --out <file.sql>');
    process.exit(2);
  }

  const posts = await getJson<WpPostEmbedded[]>('/wp-json/wp/v2/posts?per_page=100&status=publish&_embed=wp:featuredmedia');
  await sleep(PAUSE_MS);
  const categories = await getJson<WpCategory[]>('/wp-json/wp/v2/categories?per_page=100');
  if (posts.length === 100) console.warn('Warning: 100 articles came back, the most one request returns. Some may be missing.');

  // Each article's picture: kept under the same year/month path as on WordPress.
  const heroByMedia = new Map<number, string>();
  let downloaded = 0;
  for (const p of posts) {
    const media = p._embedded?.['wp:featuredmedia']?.[0];
    if (!media?.source_url) continue;
    const place = uploadPlace(media.source_url);
    if (!place) {
      console.warn(`${p.slug}: its picture has an address this import does not handle (${media.source_url}); left out`);
      continue;
    }
    heroByMedia.set(p.featured_media, place.url);
    if (!existsSync(place.file)) {
      await sleep(PAUSE_MS);
      await download(media.source_url, place.file);
      downloaded += 1;
      console.log(`downloaded ${place.url}`);
    }
  }

  const { drafts, warnings } = toDrafts(posts, new Map(categories.map((c) => [c.id, c.name])), heroByMedia);
  const now = new Date().toISOString();
  const lines = [
    `-- Article drafts imported from ${SITE} on ${now}.`,
    '-- Writes DRAFT rows only; the published copies are not touched.',
    ...drafts.map((d) => draftSql(d, now)),
  ];
  writeFileSync(resolve(out), `${lines.join('\n')}\n`);

  for (const w of warnings) console.warn(`Warning: ${w}`);
  console.log(`${drafts.length} article drafts written to ${out}; ${downloaded} picture(s) downloaded.`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
