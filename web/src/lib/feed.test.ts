import { describe, expect, it } from 'vitest';
import type { Article } from './articles';
import { FEED_MAX_ITEMS, rssFeed } from './feed';

const ORIGIN = 'https://www.safeharbours.ca';

const article = (slug: string, date: string, over: Partial<Article> = {}): Article => ({
  slug,
  title: `Title ${slug}`,
  heroImage: '',
  thumbnail: '',
  excerpt: '',
  author: '',
  date: new Date(date),
  category: '',
  related: [],
  indexOrder: 1,
  featured: false,
  body: '',
  ...over,
});
const links = (xml: string) => [...xml.matchAll(/<item>\s*<title>[^<]*<\/title>\s*<link>([^<]*)<\/link>/g)].map((m) => m[1].replace(`${ORIGIN}/resources/`, ''));

describe('the feed', () => {
  it('is an RSS 2.0 channel for the Resources page', () => {
    const xml = rssFeed([article('a', '2026-03-03T12:00:00Z')]);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"')).toBe(true);
    expect(xml).toContain('<title>Safe Harbours Resources</title>');
    expect(xml).toContain('<description>Articles about fostering in Ontario from Safe Harbours.</description>');
    expect(xml).toContain('<language>en-ca</language>');
    expect(xml).toContain(`<link>${ORIGIN}/resources</link>`);
    expect(xml).toContain(`<atom:link href="${ORIGIN}/feed" rel="self" type="application/rss+xml" />`);
    expect(xml).toContain(`<guid isPermaLink="true">${ORIGIN}/resources/a</guid>`);
    expect(xml).toContain('<pubDate>Tue, 03 Mar 2026 12:00:00 GMT</pubDate>');
    expect(xml).toContain('<lastBuildDate>Tue, 03 Mar 2026 12:00:00 GMT</lastBuildDate>');
  });

  it('carries only what the Resources page lists, newest first whatever their list order', () => {
    const xml = rssFeed([
      article('old', '2025-01-01', { indexOrder: 1 }),
      article('hidden', '2026-09-01', { indexOrder: null }), // no list position, not featured: hidden
      article('featured', '2025-06-01', { featured: true, indexOrder: null }), // featured is listed without a position
      article('new', '2026-05-01', { indexOrder: 2 }),
      article('undated', 'not a date', { indexOrder: 3 }), // no usable date: left out
    ]);
    expect(links(xml)).toEqual(['new', 'featured', 'old']);
  });

  it(`keeps the newest ${FEED_MAX_ITEMS} articles`, () => {
    // Listed oldest first, so taking the first 20 before sorting would keep the wrong ones.
    const many = Array.from({ length: FEED_MAX_ITEMS + 5 }, (_, i) => article(`a${i}`, `2026-01-${String(i + 1).padStart(2, '0')}`, { indexOrder: i }));
    const kept = links(rssFeed(many));
    expect(kept).toHaveLength(FEED_MAX_ITEMS);
    expect(kept[0]).toBe(`a${FEED_MAX_ITEMS + 4}`);
    expect(kept.at(-1)).toBe('a5');
  });

  it('escapes text and drops characters XML cannot hold, keeping tabs and line breaks', () => {
    const xml = rssFeed([article('a', '2026-01-01', { title: `Fish & <chips> "to go" 'now'`, excerpt: `Bell${String.fromCharCode(7)} rang\tthen\nstopped`, category: 'Q&A' })]);
    expect(xml).toContain('<title>Fish &amp; &lt;chips&gt; &quot;to go&quot; &apos;now&apos;</title>');
    expect(xml).toContain('<description>Bell rang\tthen\nstopped</description>');
    expect(xml).toContain('<category>Q&amp;A</category>');
  });

  it('leaves out an empty category or description', () => {
    const item = rssFeed([article('a', '2026-01-01')]).split('<item>')[1];
    expect(item).toContain('<title>Title a</title>');
    expect(item).not.toContain('<category>');
    expect(item).not.toContain('<description>');
  });

  it('is an empty channel when there are no articles', () => {
    const xml = rssFeed([]);
    expect(xml).not.toContain('<item>');
    expect(xml).not.toContain('<lastBuildDate>');
  });
});
