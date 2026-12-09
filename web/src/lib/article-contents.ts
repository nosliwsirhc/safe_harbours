// What the WordPress theme shows around an article: a "Contents" list of its
// section headings (each heading given an id to link to) and its reading time.
// Works on an article body as stored, which lib/sanitize.ts has already cleaned:
// a heading there is `<h2>` or `<h2 style="text-align:…;">`, with no id of its own.
import { decodeHTML } from 'entities';
import { slugify } from './articles';
import { toPlainText } from './sanitize';

export interface Heading {
  id: string;
  text: string;
}

const H2 = /<h2(\s[^>]*)?>([\s\S]*?)<\/h2>/g;

/** The heading's id, as WordPress makes them: lower case, words joined by dashes, apostrophes dropped. */
const headingId = (text: string) => slugify(text.replace(/['’]/g, ''));

/** The body with an id on every section heading, and the headings in order, for the Contents list. */
export function withContents(body: string): { body: string; headings: Heading[] } {
  const headings: Heading[] = [];
  const used = new Set<string>();
  const out = body.replace(H2, (whole, attrs: string | undefined, inner: string) => {
    const text = decodeHTML(toPlainText(inner));
    if (!text) return whole;
    const base = headingId(text);
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
    used.add(id);
    headings.push({ id, text });
    return `<h2${attrs ?? ''} id="${id}">${inner}</h2>`;
  });
  return { body: out, headings };
}

/** Words read in a minute, a common figure for reading on screen. */
const WORDS_PER_MINUTE = 200;

/** Minutes to read the body, at least 1. */
export function readingMinutes(body: string): number {
  const words = decodeHTML(toPlainText(body)).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}
