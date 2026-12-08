// Turns WordPress posts (as its public REST interface hands them over) into
// article drafts for this site's database. Pure functions, so they can be
// tested; `wordpress.ts` does the fetching and writing.
//
// What WordPress is allowed to decide, and what it is not:
//   - title, text, date, picture, summary, category and the order on /resources
//     come from WordPress, which is the source of truth until go-live;
//   - the text goes through the same cleaner the editor uses (sanitizeRich), so
//     an imported article is held to the same rules as one typed in the console;
//   - "related articles" an editor already chose here are kept.
// Only DRAFT rows are written. The live (published) copy changes when someone
// presses Publish in the editing console.
import { decodeHTML } from 'entities';
import { sanitizeRich } from '../src/lib/sanitize.ts';

/** The parts of a WordPress post this import reads. */
export interface WpPost {
  slug: string;
  date: string; // site-local time, e.g. 2026-11-24T12:59:17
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

/** The live site's own addresses: links to them become links on this site. */
const SITE = /^https?:\/\/(?:www\.)?safeharbours\.ca(?=[/?#]|$)/i;

/**
 * A link as it should read on this site. A link to the WordPress site becomes a
 * path here (no trailing slash, which this site does not use; uploads move to
 * /assets/uploads); any other link is left alone.
 */
export function siteLink(href: string): string {
  if (!SITE.test(href)) return href;
  const rest = href.replace(SITE, '') || '/';
  const cut = rest.search(/[?#]/);
  let path = cut === -1 ? rest : rest.slice(0, cut);
  const tail = cut === -1 ? '' : rest.slice(cut);
  path = path.replace(/^\/wp-content\/uploads\//, '/assets/uploads/');
  if (path.length > 1) path = path.replace(/\/+$/, '');
  return (path || '/') + tail;
}

/** Plain text from WordPress HTML: tags removed, codes like &#8217; turned into characters, spaces collapsed. */
export function plainText(html: string): string {
  return decodeHTML(html.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

/** The card summary: WordPress's excerpt without its "[…]", cut at a word near `max` characters. */
export function summaryOf(excerptHtml: string, max = 120): string {
  const text = plainText(excerptHtml).replace(/\s*\[(?:…|\.\.\.)\]\s*$/, '');
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max / 2 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:.–—-]+$/, '')}...`;
}

export interface CleanedBody {
  html: string;
  /** Things the cleaner removed that someone should look at (pictures inside the text). */
  warnings: string[];
}

/**
 * The article text: cleaned to what the editor allows (WordPress's pasted-in
 * styling, wrappers and pictures inside the text are removed; the words stay),
 * with links to the WordPress site turned into links on this site.
 *
 * Two WordPress shapes the editor has no place for are reshaped first, so their
 * words don't end up loose between paragraphs: a top heading (h1) that repeats
 * the title is dropped (the page already shows the title), any other becomes a
 * section heading (h2); a call-out box becomes its heading, its text and its link
 * as a paragraph.
 */
export function cleanBody(html: string, title = ''): CleanedBody {
  const warnings: string[] = [];
  const pictures = (html.match(/<img\b/gi) ?? []).length;
  if (pictures > 0) warnings.push(`${pictures} picture(s) inside the text were left out; the editor does not hold pictures in article text`);
  let reshaped = html.replace(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi, (_m, inner: string) =>
    title !== '' && plainText(inner) === title ? '' : `<h2>${inner}</h2>`,
  );
  const callouts = (reshaped.match(/<aside\b/gi) ?? []).length;
  if (callouts > 0) warnings.push(`${callouts} call-out box(es) became a plain heading, text and link; restyle them in the editor if wanted`);
  reshaped = reshaped
    .replace(/<\/?aside\b[^>]*>/gi, '')
    .replace(/<div\b[^>]*>/gi, '<p>')
    .replace(/<\/div>/gi, '</p>');
  const cleaned = sanitizeRich(reshaped).replace(/\bhref="([^"]*)"/g, (_m, href: string) => `href="${siteLink(decodeHTML(href)).replace(/"/g, '&quot;')}"`);
  return { html: cleaned.trim(), warnings };
}

/** Where a WordPress upload is kept on this site: the file on disk (under web/) and its address. */
export function uploadPlace(sourceUrl: string): { file: string; url: string } | null {
  const m = /\/wp-content\/uploads\/(\d{4}\/\d{2}\/[^/?#]+)$/.exec(sourceUrl);
  if (!m) return null;
  const rel = decodeURIComponent(m[1]);
  if (!/^\d{4}\/\d{2}\/[A-Za-z0-9._-]+$/.test(rel)) return null; // only plain file names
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

/**
 * All posts as drafts, newest first: the newest is the featured article and
 * position 1 on /resources, as on the live site.
 */
export function toDrafts(posts: WpPost[], categoryNames: ReadonlyMap<number, string>, heroUrlByMedia: ReadonlyMap<number, string>): { drafts: ArticleDraft[]; warnings: string[] } {
  const warnings: string[] = [];
  const sorted = [...posts].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.slug.localeCompare(b.slug)));
  const drafts = sorted.map((p, i): ArticleDraft => {
    const title = plainText(p.title.rendered);
    const body = cleanBody(p.content.rendered, title);
    for (const w of body.warnings) warnings.push(`${p.slug}: ${w}`);
    const hero = heroUrlByMedia.get(p.featured_media) ?? '';
    if (p.featured_media && !hero) warnings.push(`${p.slug}: its picture could not be found; it is imported without one`);
    return {
      slug: p.slug,
      title,
      heroImage: hero,
      excerpt: summaryOf(p.excerpt.rendered),
      date: p.date.slice(0, 10),
      category: categoryOf(p.categories, categoryNames),
      defaultRelated: sorted.filter((o) => o.slug !== p.slug).slice(0, 3).map((o) => o.slug),
      indexOrder: i + 1,
      featured: i === 0,
      body: body.html,
    };
  });
  return { drafts, warnings };
}

const sql = (s: string): string => `'${s.replace(/'/g, "''")}'`;

/**
 * The statement that writes one article's draft. It creates the draft or
 * replaces it, and never touches the published copy. Related articles already
 * chosen here (in the draft, else in the published copy) are kept.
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
