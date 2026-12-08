// Turns WordPress posts (as its public REST interface hands them over) into
// article drafts for this site's database. Pure functions, so they can be
// tested; `wordpress.ts` does the fetching and writing.
//
// What WordPress is allowed to decide, and what it is not:
//   - title, text, date, picture, summary, category and the order on /resources
//     come from WordPress, which is the source of truth until go-live;
//   - the text goes through the same cleaner the editor uses (sanitizeRich), and
//     that cleaner is the LAST step, so nothing done here can add markup to it;
//   - "related articles" an editor already chose here are kept.
// Only DRAFT rows are written. The live (published) copy changes when someone
// presses Publish in the editing console.
import { decodeHTML, decodeHTMLAttribute, escapeAttribute } from 'entities';
import { sanitizeRich, toPlainText } from '../src/lib/sanitize.ts';

/** The parts of a WordPress post this import reads. */
export interface WpPost {
  slug: string;
  date: string; // site-local time, e.g. 2026-11-24T12:59:17
  date_gmt: string; // the same moment in UTC (used for ordering: no clock-change ambiguity)
  title: { rendered: string };
  excerpt: { rendered: string };
  content: { rendered: string };
  categories: number[];
  featured_media: number;
}

/** One article draft, ready to be written. */
export interface ArticleDraft {
  slug: string;
  title: string;
  heroImage: string;
  excerpt: string;
  date: string;
  category: string;
  /** Related articles for an article that has none chosen yet (three newest others). */
  defaultRelated: string[];
  indexOrder: number;
  featured: boolean;
  body: string;
}

/** The live site's host names. */
const SITE_HOST = /^(?:www\.)?safeharbours\.ca$/i;
const SITE_BASE = 'https://www.safeharbours.ca/';

/**
 * A link as it should read on this site. A link to the WordPress site (written
 * in full, or starting with "/") becomes a path here: no trailing slash, which
 * this site does not use; uploads move to /assets/uploads; an article linked at
 * the site's root (/<slug>/) moves to /resources/<slug>. Any other link (another
 * site, mailto:, a #section, a relative path) is left exactly as it is.
 */
export function siteLink(href: string, articleSlugs: ReadonlySet<string> = new Set()): string {
  const v = href.trim();
  if (!/^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(v)) return href; // #section, relative paths
  let url: URL;
  try {
    url = new URL(v, SITE_BASE);
  } catch {
    return href;
  }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || !SITE_HOST.test(url.hostname)) return href;
  // The URL parser has already turned backslashes into slashes and dropped tabs;
  // repeated leading slashes would read as another host, so they become one.
  let path = url.pathname.replace(/^\/+/, '/').replace(/^\/wp-content\/uploads\//, '/assets/uploads/');
  if (path.length > 1) path = path.replace(/\/+$/, '');
  const atRoot = /^\/([^/]+)$/.exec(path);
  if (atRoot && articleSlugs.has(atRoot[1])) path = `/resources/${atRoot[1]}`;
  return (path || '/') + url.search + url.hash;
}

/** Plain text from WordPress HTML: tags removed (the site's own toPlainText), codes like &#8217; turned into characters. */
export function plainText(html: string): string {
  return decodeHTML(toPlainText(html)).replace(/\s+/g, ' ').trim();
}

/**
 * The card summary, as the site's own summaries are made: the first 20 words of
 * WordPress's excerpt and "...". (WordPress's excerpts for these articles are
 * all automatic: the opening words of the text, ending in "[…]".)
 */
export function summaryOf(excerptHtml: string, words = 20): string {
  const all = plainText(excerptHtml).replace(/\s*\[(?:…|\.\.\.)\]\s*$/, '').split(' ').filter(Boolean);
  return all.length <= words ? all.join(' ') : `${all.slice(0, words).join(' ')}...`;
}

export interface CleanedBody {
  html: string;
  /** What was reshaped or left out that someone should look at. */
  warnings: string[];
  /** Links to this site's top level (/<something>) that are not articles: each should be a page here. */
  rootLinks: string[];
}

/**
 * The article text, cleaned to what the editor allows: WordPress's pasted-in
 * styling, wrappers and pictures inside the text are removed; the words stay.
 *
 * Before cleaning, three things are reshaped:
 *   - a top heading (h1) that repeats the title is dropped (the page already
 *     shows the title); any other becomes a section heading (h2);
 *   - a call-out box becomes its heading, its text, and its links as a paragraph;
 *   - each link's address goes through `siteLink`.
 * The cleaner then runs over the result, last, as it does on every save in the
 * editor. Whatever the steps above produce, only what the cleaner allows is kept.
 */
export function cleanBody(html: string, title = '', articleSlugs: ReadonlySet<string> = new Set()): CleanedBody {
  const warnings: string[] = [];
  const pictures = (html.match(/<img\b/gi) ?? []).length;
  if (pictures > 0) warnings.push(`${pictures} picture(s) inside the text were left out; the editor does not hold pictures in article text`);

  let reshaped = html.replace(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi, (_m, inner: string) => {
    if (title !== '' && plainText(inner).toLowerCase() === title.toLowerCase()) {
      warnings.push('a top heading repeating the title was dropped');
      return '';
    }
    warnings.push('a top heading became a section heading');
    return `<h2>${inner}</h2>`;
  });

  // Call-out boxes: their link wrapper becomes a paragraph, the box itself goes.
  let callouts = 0;
  reshaped = reshaped.replace(/<aside\b[^>]*>([\s\S]*?)<\/aside>/gi, (_m, inner: string) => {
    callouts += 1;
    return inner.replace(/<div\b[^>]*>/gi, '<p>').replace(/<\/div\s*>/gi, '</p>');
  });
  if (callouts > 0) warnings.push(`${callouts} call-out box(es) became a plain heading, text and link; restyle them in the editor if wanted (after the final import)`);
  const otherWrappers = (reshaped.match(/<div\b/gi) ?? []).length;
  if (otherWrappers > 0) warnings.push(`${otherWrappers} other wrapper(s) were removed; check the text around them reads as paragraphs`);

  // Link addresses, inside link tags only. The value is decoded as an attribute
  // and escaped again as one; the cleaner below checks it once more.
  const rootLinks = new Set<string>();
  reshaped = reshaped.replace(/<a\b[^>]*>/gi, (tag) =>
    tag.replace(/(\shref\s*=\s*)(["'])([\s\S]*?)\2/i, (_m, lead: string, _q: string, value: string) => {
      const link = siteLink(decodeHTMLAttribute(value), articleSlugs);
      const top = /^\/([^/?#]+)(?:[?#]|$)/.exec(link);
      if (top) rootLinks.add(`/${top[1]}`);
      return `${lead}"${escapeAttribute(link)}"`;
    }),
  );

  return { html: sanitizeRich(reshaped).trim(), warnings, rootLinks: [...rootLinks] };
}

/** The picture types an article may have. (Not SVG: an SVG file can hold a script.) */
export const PICTURE_TYPES: ReadonlySet<string> = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

/**
 * Where a WordPress upload is kept on this site: the file (relative to web/) and
 * its address. Only the live site's own uploads, with a plain file name, are
 * accepted; anything else is null.
 */
export function uploadPlace(sourceUrl: string): { file: string; url: string } | null {
  let url: URL;
  try {
    url = new URL(sourceUrl);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || !SITE_HOST.test(url.hostname)) return null;
  const m = /^\/wp-content\/uploads\/(\d{4}\/\d{2}\/[^/]+)$/.exec(url.pathname);
  if (!m) return null;
  let rel: string;
  try {
    rel = decodeURIComponent(m[1]);
  } catch {
    return null;
  }
  // A plain file name: starts with a letter or digit (no "." or "..", no hidden files).
  if (!/^\d{4}\/\d{2}\/[A-Za-z0-9][A-Za-z0-9._-]*\.(?:jpe?g|png|webp|gif)$/i.test(rel)) return null;
  return { file: `public/assets/uploads/${rel}`, url: `/assets/uploads/${rel}` };
}

/**
 * The category shown here: WordPress's first category other than
 * "Uncategorized", or "Uncategorized" if that is all it has.
 */
export function categoryOf(ids: number[], names: ReadonlyMap<number, string>): string {
  const all = ids.map((id) => names.get(id)).filter((n): n is string => typeof n === 'string' && n !== '');
  return all.find((n) => n.toLowerCase() !== 'uncategorized') ?? (all.length > 0 ? all[0] : '');
}

/** An article address this site can serve: lowercase words and dashes, one part. */
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * All posts as drafts, newest first: the newest is the featured article and
 * first on /resources ("Featured Post - (Most Recent)" on the live site).
 * `categoryNames` must already be plain text.
 */
export function toDrafts(
  posts: WpPost[],
  categoryNames: ReadonlyMap<number, string>,
  heroUrlByMedia: ReadonlyMap<number, string>,
  isPage: (path: string) => boolean = () => true,
): { drafts: ArticleDraft[]; warnings: string[] } {
  const warnings: string[] = [];
  const usable = posts.filter((p) => {
    if (SLUG.test(p.slug)) return true;
    warnings.push(`"${p.slug}": an address this site can't serve (only lowercase letters, numbers and dashes); not imported`);
    return false;
  });
  const sorted = [...usable].sort((a, b) => (a.date_gmt < b.date_gmt ? 1 : a.date_gmt > b.date_gmt ? -1 : a.slug < b.slug ? -1 : 1));
  const slugs = new Set(sorted.map((p) => p.slug));
  const drafts = sorted.map((p, i): ArticleDraft => {
    const title = plainText(p.title.rendered);
    const body = cleanBody(p.content.rendered, title, slugs);
    for (const w of body.warnings) warnings.push(`${p.slug}: ${w}`);
    for (const link of body.rootLinks.filter((l) => !isPage(l))) {
      warnings.push(`${p.slug}: links to ${link}, which is not a page or an article here (an old address?). Fix the link in WordPress, or add a redirect`);
    }
    const hero = heroUrlByMedia.get(p.featured_media) ?? '';
    if (p.featured_media && !hero) warnings.push(`${p.slug}: its picture could not be imported; it comes in without one`);
    return {
      slug: p.slug,
      title,
      heroImage: hero,
      excerpt: summaryOf(p.excerpt.rendered),
      date: p.date.slice(0, 10),
      category: categoryOf(p.categories, categoryNames),
      defaultRelated: sorted.filter((o) => o.slug !== p.slug).slice(0, 3).map((o) => o.slug),
      // From 0, as the seeded articles are, so a new article isn't placed after an older published one.
      indexOrder: i,
      featured: i === 0,
      body: body.html,
    };
  });
  return { drafts, warnings };
}

/** A text value for SQLite: quotes doubled; a NUL character (which would cut the statement short) removed. */
const sql = (s: string): string => `'${s.split(String.fromCharCode(0)).join('').replace(/'/g, "''")}'`;

/** D1 refuses a single statement longer than this. */
export const MAX_STATEMENT = 100_000;

/**
 * The statement that writes one article's draft. It creates the draft or
 * replaces it (including any edits made to that draft in the console), and
 * never touches the published copy. Related articles already chosen here (in
 * the draft, else in the published copy) are kept; an article with none gets
 * the three newest others.
 */
export function draftSql(d: ArticleDraft, now: string): string {
  const slug = sql(d.slug);
  const related = `COALESCE((SELECT related FROM articles WHERE slug = ${slug} AND state = 'draft' AND related <> '[]'), (SELECT related FROM articles WHERE slug = ${slug} AND state = 'published' AND related <> '[]'), ${sql(JSON.stringify(d.defaultRelated))})`;
  return (
    'INSERT INTO articles (slug,state,title,hero_image,thumbnail,excerpt,author,date,category,related,index_order,featured,body,updated_at) VALUES (' +
    [slug, "'draft'", sql(d.title), sql(d.heroImage), sql(d.heroImage), sql(d.excerpt), "'Safe Harbours'", sql(d.date), sql(d.category), related, String(d.indexOrder), d.featured ? '1' : '0', sql(d.body), sql(now)].join(',') +
    ') ON CONFLICT(slug, state) DO UPDATE SET title = excluded.title, hero_image = excluded.hero_image, thumbnail = excluded.thumbnail, excerpt = excluded.excerpt, author = excluded.author, date = excluded.date, category = excluded.category, related = excluded.related, index_order = excluded.index_order, featured = excluded.featured, body = excluded.body, updated_at = excluded.updated_at;'
  );
}
