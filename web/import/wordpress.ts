// Brings the resource articles over from the live WordPress site as drafts.
//
//   cd web
//   node import/wordpress.ts --out ../import-articles.sql
//   npx wrangler d1 execute safeharbours-jobs --local --file=../import-articles.sql    # this machine
//   npx wrangler d1 execute safeharbours-jobs --remote --file=../import-articles.sql   # the deployed site (owner's word first)
//
// It reads the WordPress site's PUBLIC interface only (no sign-in), downloads
// each article's picture into public/assets/uploads/ if it is not there yet,
// and writes the SQL that creates or replaces each article's DRAFT. Nothing is
// published: an editor checks each article in /admin/articles and presses
// Publish.
//
// RUNNING IT AGAIN REPLACES EVERY ARTICLE'S DRAFT, including any changes made to
// a draft in the editing console. Run it once more just before go-live, and make
// changes in the console only after that last run.
//
// See docs/plans/wordpress-migration.md, web/db/README.md and import/articles.ts.
import { existsSync, mkdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAX_STATEMENT, PICTURE_TYPES, draftSql, isImportableSlug, plainText, toDrafts, uploadPlace, type WpPost } from './articles.ts';

const SITE = 'https://www.safeharbours.ca';
const HEADERS = { 'user-agent': 'Mozilla/5.0 (compatible; site-import)', accept: 'application/json' };
// The live site's robots file asks for a pause between requests.
const PAUSE_MS = 3000;
const TIMEOUT_MS = 30_000;
const PER_PAGE = 100;
/** The web/ folder, whichever folder the script is run from. */
const WEB = fileURLToPath(new URL('..', import.meta.url));

interface WpCategory { id: number; name: string }
interface WpMedia { id: number; source_url: string }
interface WpPostEmbedded extends WpPost { _embedded?: { 'wp:featuredmedia'?: WpMedia[] } }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One page of a WordPress list. Stops the import if the list has more than one page: it would be incomplete. */
async function getList(path: string): Promise<unknown[]> {
  const res = await fetch(`${SITE}${path}`, { headers: HEADERS, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`${path}: the WordPress site answered ${res.status}`);
  const data: unknown = await res.json();
  if (!Array.isArray(data)) throw new Error(`${path}: WordPress did not answer with a list`);
  // WordPress says how many pages the list has. Without a plain number there, a
  // full first page may mean there is more; a count of 0 must come with no items.
  const header = res.headers.get('x-wp-totalpages')?.trim();
  const pages = header === undefined || header === '' ? (data.length >= PER_PAGE ? Number.NaN : 1) : /^\d+$/.test(header) ? Number(header) : Number.NaN;
  const complete = pages === 1 || (pages === 0 && data.length === 0);
  if (!complete) throw new Error(`${path}: WordPress may have more than one page of results; this import reads only the first. Nothing was written.`);
  return data as unknown[];
}

/** Download a picture, written whole or not at all. Only the live site's own uploads, only picture types (not SVG). */
async function download(url: string, file: string): Promise<void> {
  const res = await fetch(url, { headers: { 'user-agent': HEADERS['user-agent'] }, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`${url}: the WordPress site answered ${res.status}`);
  const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (!PICTURE_TYPES.has(type)) throw new Error(`${url}: not a picture this site accepts (${type || 'no type'})`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length === 0) throw new Error(`${url}: the picture came back empty`);
  mkdirSync(dirname(file), { recursive: true });
  const partial = `${file}.partial`;
  try {
    writeFileSync(partial, bytes);
    renameSync(partial, file);
  } finally {
    rmSync(partial, { force: true });
  }
}

async function main(): Promise<void> {
  const outAt = process.argv.indexOf('--out');
  const out = outAt === -1 ? '' : (process.argv[outAt + 1] ?? '');
  if (!out || out.startsWith('-')) {
    console.error('Usage: node import/wordpress.ts --out <file.sql>');
    process.exit(2);
  }
  const outFile = resolve(out);
  if (!existsSync(dirname(outFile))) {
    console.error(`The folder for ${outFile} does not exist.`);
    process.exit(2);
  }

  const posts = (await getList(`/wp-json/wp/v2/posts?per_page=${PER_PAGE}&status=publish&_embed=wp:featuredmedia`)) as WpPostEmbedded[];
  await sleep(PAUSE_MS);
  const categories = (await getList(`/wp-json/wp/v2/categories?per_page=${PER_PAGE}`)) as WpCategory[];

  // Each article's picture: kept under the same year/month path as on WordPress.
  const heroByMedia = new Map<number, string>();
  let downloaded = 0;
  for (const p of posts) {
    if (!isImportableSlug(p.slug)) continue; // not imported (toDrafts says so); don't fetch its picture
    const media = p._embedded?.['wp:featuredmedia']?.[0];
    if (!media?.source_url) continue;
    const place = uploadPlace(media.source_url);
    if (!place) {
      console.warn(`Warning: ${p.slug}: its picture is not a plain upload on the WordPress site (${media.source_url}); left out`);
      continue;
    }
    heroByMedia.set(p.featured_media, place.url);
    const file = resolve(WEB, place.file);
    if (!existsSync(file)) {
      await sleep(PAUSE_MS);
      await download(media.source_url, file);
      downloaded += 1;
      console.log(`downloaded ${place.url}`);
    }
  }

  // WordPress hands category names over HTML-encoded ("Costs &amp; Support").
  const names = new Map(categories.map((c) => [c.id, plainText(c.name)]));
  // A link to this site is fine when the site has a file, or a page file, for it.
  const isServed = (path: string) => {
    if (path === '/') return true;
    if (path.startsWith('/assets/')) {
      let file: string;
      try {
        file = resolve(WEB, `public${decodeURI(path)}`);
      } catch {
        return false; // a stray "%": not a file here
      }
      return statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;
    }
    return existsSync(resolve(WEB, `src/pages${path}.astro`)) || existsSync(resolve(WEB, `src/pages${path}/index.astro`));
  };
  const { drafts, warnings } = toDrafts(posts, names, heroByMedia, isServed);
  const now = new Date().toISOString();
  const statements = drafts.map((d) => draftSql(d, now));
  for (const [i, s] of statements.entries()) {
    const bytes = Buffer.byteLength(s, 'utf8');
    if (bytes > MAX_STATEMENT) warnings.push(`${drafts[i].slug}: its text is too long for one database statement (${bytes} bytes); applying the file will fail on it`);
  }
  const lines = [
    `-- Article drafts imported from ${SITE} on ${now}.`,
    '-- Writes DRAFT rows only; the published copies are not touched.',
    '-- Replaces each article\'s existing draft, including changes made to it in the editing console.',
    ...statements,
  ];
  writeFileSync(outFile, `${lines.join('\n')}\n`);

  for (const w of warnings) console.warn(`Warning: ${w}`);
  console.log(`${drafts.length} article drafts written to ${outFile}; ${downloaded} picture(s) downloaded.`);
  console.log('Applying this file replaces each article\'s draft, including any changes made to it in the editing console.');
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
